/**
 * WebSocket 中继端到端测试（在容器内运行）
 * 用法：node relay/e2e-test.js <接入码> <会话码>
 */
"use strict";
const WebSocket = require("ws");

const code = process.argv[2];
const session = process.argv[3];
if (!code || !session) {
  console.error("用法: node relay/e2e-test.js <接入码> <会话码>");
  process.exit(1);
}

const BASE = "ws://127.0.0.1:3100/ws";
const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "[PASS]" : "[FAIL]"} ${name}${detail ? " - " + detail : ""}`);
}

const agent = new WebSocket(`${BASE}?role=agent&code=${encodeURIComponent(code)}&version=test-1.0`);
let admin;
let agentWelcome = false;
let adminWelcome = false;
let gotFrame = false;
let gotCommand = false;
let gotAck = false;

const timer = setTimeout(() => {
  console.error("\n[TIMEOUT] 测试超时");
  finish();
}, 20000);

agent.on("message", (raw, isBinary) => {
  if (isBinary) return;
  const msg = JSON.parse(raw.toString());
  if (msg.type === "welcome") {
    agentWelcome = true;
    check("Agent 鉴权 welcome", msg.role === "agent");
    // Agent 上线后再让 admin 连接
    admin = new WebSocket(`${BASE}?role=admin&code=${encodeURIComponent(session)}`);
    bindAdmin();
  }
  if (msg.type === "presence" && (msg.adminCount > 0 || msg.adminCount === true)) {
    check("Agent 收到管理员上线通知", true);
  }
  if (msg.type === "mouse_click" && !gotCommand) {
    gotCommand = true;
    check("Agent 收到管理端控制指令", msg.x === 100 && msg.y === 200);
    // 模拟 Agent 回执
    agent.send(JSON.stringify({ type: "ack", id: msg.id, ok: true, message: "click executed" }));
  }
});

agent.on("error", (e) => { console.error("[agent ws error]", e.message); finish(); });

function bindAdmin() {
  admin.on("message", (raw, isBinary) => {
    if (isBinary) {
      if (raw.length >= 8 && !gotFrame) {
        gotFrame = true;
        const w = raw.readInt32LE(0);
        const h = raw.readInt32LE(4);
        check("管理端收到 Agent 画面帧", raw.length > 8, `${w}x${h}, ${raw.length} bytes`);
        // 收到画面后下发点击指令
        admin.send(JSON.stringify({ type: "mouse_click", x: 100, y: 200, button: "left", screenWidth: w, screenHeight: h }));
      }
      return;
    }
    const msg = JSON.parse(raw.toString());
    if (msg.type === "welcome") {
      adminWelcome = true;
      check("Admin 鉴权 welcome", msg.role === "admin");
      // 鉴权通过后再推一帧测试画面（Agent 推二进制帧）
      const w = 1920, h = 1080;
      const header = Buffer.alloc(8);
      header.writeInt32LE(w, 0);
      header.writeInt32LE(h, 4);
      const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9, 1, 2, 3, 4]);
      agent.send(Buffer.concat([header, jpeg]));
    }
    if (msg.type === "presence" && (msg.agentOnline > 0 || msg.agentOnline === true)) {
      check("Admin 收到 Agent 在线通知", true);
    }
    if (msg.type === "ack" && !gotAck) {
      gotAck = true;
      check("Admin 收到 Agent 执行回执", msg.ok === true);
      finish();
    }
    if (msg.type === "error") {
      console.log("[server error]", msg.message);
    }
  });
  admin.on("error", (e) => { console.error("[admin ws error]", e.message); finish(); });

  admin.on("open", () => {
    // 连接建立后由 welcome 消息触发推帧，这里不需要额外动作
  });
}

function finish() {
  clearTimeout(timer);
  try { agent?.close(); } catch {}
  try { admin?.close(); } catch {}
  const passed = results.filter(r => r.ok).length;
  console.log(`\n结果：${passed}/${results.length} 项通过`);
  process.exit(passed === results.length && results.length >= 6 ? 0 : 1);
}
