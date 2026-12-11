/**
 * remoteconsole WebSocket 中继服务
 *
 * 作用：把"管理端浏览器"与"客户机原生 Agent"接到同一个房间，双向转发指令与画面。
 * - Agent 连接：  ws://host:3100/ws?role=agent&code=<接入码>
 * - Admin 连接：  ws://host:3100/ws?role=admin&code=<协助码/sessionCode>
 *
 * 鉴权：接入码/协助码需能在数据库里查到，取的 deviceId 作为房间 ID。
 * 安全性：仅房间内转发，服务端不落库画面（画面是高频二进制流），指令必须带白名单 type。
 *
 * 该进程由 docker/entrypoint.sh 与 Next.js 一起启动，外部经 nginx 的 /ws 路径访问（wss）。
 */
"use strict";

const http = require("http");
const { WebSocketServer, WebSocket } = require("ws");
const pg = require("pg");

const PORT = Number(process.env.RELAY_PORT || 3100);
const DATABASE_URL = process.env.DATABASE_URL || "";
const MAX_FRAME_BYTES = 2 * 1024 * 1024; // 单条消息上限 2MB（JPEG 帧足够）

if (!DATABASE_URL) {
  console.error("[relay] 缺少 DATABASE_URL，无法鉴权，退出");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 5 });

/** 消息类型白名单：admin 只能下发这些指令，agent 只能回这些类型 */
const ADMIN_COMMANDS = new Set([
  "mouse_click", "mouse_move", "mouse_down", "mouse_up", "wheel",
  "key_input", "hotkey", "exec_command", "ping", "screen_request",
]);
const AGENT_MESSAGES = new Set([
  "screen", "ack", "pong", "agent_info", "screenshot",
]);

/** rooms: Map<deviceId, { agent: Set<ws>, admins: Set<ws> }> */
const rooms = new Map();

function getRoom(deviceId) {
  let room = rooms.get(deviceId);
  if (!room) {
    room = { agent: new Set(), admins: new Set() };
    rooms.set(deviceId, room);
  }
  return room;
}

function safeSend(ws, obj) {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    // Buffer 是二进制画面帧，必须原样透传；字符串/对象才做 JSON 序列化
    const data = Buffer.isBuffer(obj) ? obj
      : typeof obj === "string" ? obj
        : JSON.stringify(obj);
    if (Buffer.byteLength(data) > MAX_FRAME_BYTES) return;
    ws.send(data);
  } catch {
    // 忽略单个客户端的发送失败
  }
}

function broadcast(peers, obj, exclude) {
  for (const peer of peers) {
    if (peer === exclude) continue;
    safeSend(peer, obj);
  }
}

/** 通知房间内对端：某人上线/离线 */
function notifyPresence(room) {
  const agentOnline = room.agent.size > 0;
  const adminCount = room.admins.size;
  for (const a of room.agent) safeSend(a, { type: "presence", agentOnline, adminCount });
  for (const m of room.admins) safeSend(m, { type: "presence", agentOnline, adminCount });
}

/** 清理空房间 */
function cleanupRoom(deviceId, room) {
  if (room.agent.size === 0 && room.admins.size === 0) {
    rooms.delete(deviceId);
  }
}

/**
 * 解析房间。返回 { deviceId, deviceName } 或 { error }（error 为给对端看的中文提示）。
 *
 * - agent：凭【设备接入码】(EN-xxxxxx) 找到设备。
 * - admin：凭【协助码/会话码】(6 位数字) 找到会话，再由会话定位设备。
 *   会话未绑定设备时：
 *     1) 若连接带了 deviceId 参数（管理端在面板里手选），用它并把绑定写回会话；
 *     2) 否则若当前恰好只有一个 Agent 在线，自动绑定到它（单人协助的常见场景）。
 */
async function resolveDevice(role, code, requestedDeviceId) {
  if (!code) return { error: "缺少 code 参数" };

  if (role === "agent") {
    const { rows } = await pool.query(
      "SELECT id, name FROM devices WHERE enrollment_code = $1 LIMIT 1",
      [code],
    );
    if (!rows[0]) {
      return {
        error:
          `设备接入码 ${code} 无效：系统中不存在该设备。` +
          "请到控制台「设备」页面点「复制接入码」，填入形如 EN-310011 的接入码（不是 6 位协助码）。",
      };
    }
    await pool.query(
      "UPDATE devices SET status = 'online', last_seen_at = now() WHERE id = $1",
      [rows[0].id],
    );
    return { deviceId: rows[0].id, deviceName: rows[0].name };
  }

  if (role === "admin") {
    const { rows } = await pool.query(
      "SELECT id, code, device_id FROM support_sessions WHERE code = $1 LIMIT 1",
      [code],
    );
    if (!rows[0]) {
      return { error: `协助码 ${code} 不存在或已失效` };
    }
    const session = rows[0];

    if (session.device_id) {
      return { deviceId: session.device_id, deviceName: session.code };
    }

    // 会话未绑定设备：优先用管理端显式指定的设备
    if (requestedDeviceId) {
      const dev = await pool.query(
        "SELECT id, name FROM devices WHERE id = $1 LIMIT 1",
        [requestedDeviceId],
      );
      if (dev.rows[0]) {
        await pool.query(
          "UPDATE support_sessions SET device_id = $1 WHERE id = $2 AND device_id IS NULL",
          [dev.rows[0].id, session.id],
        );
        return { deviceId: dev.rows[0].id, deviceName: session.code };
      }
    }

    // 兜底：当前恰好只有一个 Agent 在线时自动绑定
    const online = [];
    for (const [deviceId, room] of rooms) {
      if (room.agent.size > 0) online.push(deviceId);
    }
    if (online.length === 1) {
      await pool.query(
        "UPDATE support_sessions SET device_id = $1 WHERE id = $2 AND device_id IS NULL",
        [online[0], session.id],
      );
      return { deviceId: online[0], deviceName: session.code };
    }

    if (online.length > 1) {
      return {
        error: `会话未绑定设备，且当前有 ${online.length} 台 Agent 在线，请在「远程控制」面板中选择要控制的设备。`,
      };
    }
    return {
      error:
        "会话未绑定设备，且当前没有 Agent 在线。" +
        "请先在客户机运行 RemoteAgent.exe 并填入正确的设备接入码（形如 EN-310011）。",
    };
  }

  return { error: "role 参数无效" };
}

const server = http.createServer((_req, res) => {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: true, service: "remotecontrol-relay" }));
});

const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME_BYTES });

server.on("upgrade", (request, socket, head) => {
  let url;
  try {
    url = new URL(request.url, "http://localhost");
  } catch {
    socket.destroy();
    return;
  }
  if (url.pathname !== "/ws") {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit("connection", ws, {
      role: url.searchParams.get("role"),
      code: url.searchParams.get("code"),
      version: url.searchParams.get("version"),
      deviceId: url.searchParams.get("deviceId"),
    });
  });
});

wss.on("connection", async (ws, ctx) => {
  const role = ctx.role === "agent" ? "agent" : ctx.role === "admin" ? "admin" : null;
  if (!role || !ctx.code) {
    safeSend(ws, { type: "error", message: "缺少 role 或 code 参数" });
    ws.close(1008, "bad params");
    return;
  }

  let identity;
  try {
    identity = await resolveDevice(role, ctx.code, ctx.deviceId);
  } catch (err) {
    console.error("[relay] 鉴权查询失败:", err.message);
    safeSend(ws, { type: "error", message: "鉴权服务暂时不可用" });
    ws.close(1011, "auth error");
    return;
  }

  if (!identity || identity.error || !identity.deviceId) {
    const message = identity?.error || "接入码或协助码无效 / 会话未绑定设备";
    console.log(`[relay] ${role} 鉴权失败（code=${ctx.code}）：${message}`);
    safeSend(ws, { type: "error", message });
    ws.close(1008, "unauthorized");
    return;
  }

  const { deviceId, deviceName } = identity;
  const room = getRoom(deviceId);
  if (role === "agent") {
    // 一个设备同时只允许一个 Agent，避免多源画面打架
    for (const old of room.agent) {
      safeSend(old, { type: "error", message: "该设备的 Agent 已在别处连接" });
      old.close(4001, "agent replaced");
      room.agent.delete(old);
    }
    room.agent.add(ws);
  } else {
    room.admins.add(ws);
  }

  ws.isAlive = true;
  ws.on("pong", () => { ws.isAlive = true; });

  ws.roomId = deviceId;
  ws.role = role;

  console.log(`[relay] ${role} 加入房间 ${deviceId} (${deviceName || "-"})，当前 agent=${room.agent.size} admin=${room.admins.size}`);
  safeSend(ws, { type: "welcome", role, deviceId, deviceName, agentVersion: ctx.version || null });
  notifyPresence(room);

  ws.on("message", (raw, isBinary) => {
    const targetRoom = rooms.get(deviceId);
    if (!targetRoom) return;

    // 画面帧允许二进制透传：agent 发来的二进制直接广播给所有 admin
    if (isBinary) {
      if (role === "agent") broadcast(targetRoom.admins, raw, null);
      return;
    }

    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      safeSend(ws, { type: "error", message: "消息不是合法 JSON" });
      return;
    }

    if (role === "admin") {
      if (!ADMIN_COMMANDS.has(msg.type)) {
        safeSend(ws, { type: "error", message: `不支持的指令类型: ${msg.type}` });
        return;
      }
      if (targetRoom.agent.size === 0) {
        safeSend(ws, { type: "error", message: "客户机 Agent 当前不在线" });
        return;
      }
      // 注入追踪id，便于 agent 回执对应
      if (!msg.id) msg.id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      broadcast(targetRoom.agent, msg, null);
    } else if (role === "agent") {
      if (!AGENT_MESSAGES.has(msg.type)) {
        safeSend(ws, { type: "error", message: `不支持的 Agent 消息类型: ${msg.type}` });
        return;
      }
      broadcast(targetRoom.admins, msg, null);
    }
  });

  ws.on("close", () => {
    const current = rooms.get(deviceId);
    if (!current) return;
    if (role === "agent") current.agent.delete(ws);
    else current.admins.delete(ws);
    console.log(`[relay] ${role} 离开房间 ${deviceId}`);
    notifyPresence(current);
    cleanupRoom(deviceId, current);
  });

  ws.on("error", () => {
    // close 事件会负责清理
  });
});

// 心跳：30 秒无 pong 视为掉线
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    try { ws.ping(); } catch { /* ignore */ }
  }
}, 30000);

wss.on("close", () => clearInterval(heartbeat));

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[relay] WebSocket 中继已监听 0.0.0.0:${PORT} (/ws)`);
});

function shutdown() {
  clearInterval(heartbeat);
  for (const ws of wss.clients) ws.terminate();
  wss.close();
  server.close(() => pool.end(() => process.exit(0)));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
