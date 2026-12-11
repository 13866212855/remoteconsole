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

async function resolveDevice(role, code) {
  if (!code) return null;
  if (role === "agent") {
    const { rows } = await pool.query(
      'SELECT id, name, status FROM devices WHERE enrollment_code = $1 LIMIT 1',
      [code],
    );
    if (rows[0]) {
      await pool.query(
        "UPDATE devices SET status = 'online', last_seen_at = now() WHERE id = $1",
        [rows[0].id],
      );
      return { deviceId: rows[0].id, deviceName: rows[0].name };
    }
    return null;
  }
  if (role === "admin") {
    const { rows } = await pool.query(
      'SELECT id, code, device_id, status FROM support_sessions WHERE code = $1 LIMIT 1',
      [code],
    );
    if (rows[0] && rows[0].device_id) {
      return { deviceId: rows[0].device_id, deviceName: rows[0].code };
    }
    return null;
  }
  return null;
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
    identity = await resolveDevice(role, ctx.code);
  } catch (err) {
    console.error("[relay] 鉴权查询失败:", err.message);
    safeSend(ws, { type: "error", message: "鉴权服务暂时不可用" });
    ws.close(1011, "auth error");
    return;
  }

  if (!identity) {
    safeSend(ws, { type: "error", message: "接入码或协助码无效 / 会话未绑定设备" });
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
