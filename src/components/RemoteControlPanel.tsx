"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Keyboard,
  MousePointer2,
  Send,
  Terminal,
  Unplug,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Button, Card, CopyButton, Input, Select } from "@/components/ui";
import { cn } from "@/lib/utils";

type ConnState = "connecting" | "online" | "agent-offline" | "offline";

/**
 * 远程控制面板（WebSocket 实时版）
 * - 管理端凭 sessionCode 鉴权进入房间；
 * - 客户机原生 Agent 凭接入码进入同一房间并持续推送 JPEG 帧；
 * - 点击画面发鼠标事件、输入框发文本、热键、命令，全部经 WS 实时下发。
 */
export default function RemoteControlPanel({
  sessionCode,
  deviceId,
  deviceName,
  disabled,
}: {
  sessionCode: string;
  deviceId: string | null;
  deviceName?: string | null;
  disabled?: boolean;
}) {
  const [state, setState] = useState<ConnState>("connecting");
  const [frame, setFrame] = useState<{ dataUrl: string; w: number; h: number } | null>(null);
  const [fps, setFps] = useState(0);
  const [lastAck, setLastAck] = useState<string>("");
  const [fatal, setFatal] = useState<string>("");
  const [text, setText] = useState("");
  const [command, setCommand] = useState("");
  const [allowExec, setAllowExec] = useState(false);
  const [deviceOptions, setDeviceOptions] = useState<
    { id: string; name: string; enrollmentCode: string }[]
  >([]);
  const [pickedDeviceId, setPickedDeviceId] = useState<string>("");

  // 会话未绑定设备时，拉取设备列表供管理员选择，并显示该设备的接入码
  useEffect(() => {
    if (deviceId) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/devices");
        const data = await res.json();
        if (cancelled) return;
        const list = (data.devices ?? []) as {
          id: string;
          name: string;
          enrollmentCode: string;
        }[];
        setDeviceOptions(list);
        if (list.length > 0) setPickedDeviceId((cur) => cur || list[0].id);
      } catch {
        // 拉取失败时保持空列表，面板会给出提示
      }
    })();
    return () => { cancelled = true; };
  }, [deviceId]);

  // 实际用于定位房间的设备：会话已绑定优先，否则用管理员手选
  const effectiveDeviceId = deviceId || pickedDeviceId || null;
  const pickedDevice = deviceOptions.find((d) => d.id === pickedDeviceId) ?? null;

  const wsRef = useRef<WebSocket | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const frameCountRef = useRef(0);
  const dragRef = useRef(false);
  const reconnectTimer = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const lastServerErrorRef = useRef<string>("");

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (reconnectTimer.current) window.clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
    };
  }, []);

  const connect = useCallback(() => {
    if (!sessionCode || disabled) return;
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    // 会话未绑定设备时，带上管理员在面板里选中的 deviceId 供中继定位房间
    const deviceParam = effectiveDeviceId
      ? `&deviceId=${encodeURIComponent(effectiveDeviceId)}`
      : "";
    const url = `${proto}//${window.location.host}/ws?role=admin&code=${encodeURIComponent(sessionCode)}${deviceParam}`;
    setState("connecting");
    setFatal("");
    lastServerErrorRef.current = "";

    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      setState("offline");
      return;
    }
    ws.binaryType = "arraybuffer";
    wsRef.current = ws;

    ws.onopen = () => {
      // 连接成功只是鉴权通过，Agent 是否在线看 presence 消息
    };

    ws.onmessage = (event) => {
      if (typeof event.data === "string") {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "welcome") {
            setState("agent-offline");
          } else if (msg.type === "presence") {
            setState(msg.agentOnline > 0 || msg.agentOnline === true ? "online" : "agent-offline");
          } else if (msg.type === "ack") {
            setLastAck(msg.message ?? (msg.ok ? "已执行" : "执行失败"));
          } else if (msg.type === "error") {
            lastServerErrorRef.current = String(msg.message ?? "");
            setLastAck(`错误：${msg.message}`);
          }
        } catch {
          // 忽略非法文本消息
        }
        return;
      }

      // 二进制帧：前 4 字节宽度，接着 4 字节高度，其余为 JPEG
      const buf = event.data as ArrayBuffer;
      if (buf.byteLength < 8) return;
      const view = new DataView(buf);
      const w = view.getInt32(0, true);
      const h = view.getInt32(4, true);
      const bytes = new Uint8Array(buf, 8);
      let binary = "";
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      const dataUrl = `data:image/jpeg;base64,${btoa(binary)}`;
      frameCountRef.current += 1;
      if (mountedRef.current) setFrame({ dataUrl, w, h });
    };

    ws.onclose = (ev) => {
      if (!mountedRef.current || disabled) return;
      setState("offline");
      // 1008 = 鉴权失败（接入码/协助码无效、会话未绑定设备）。这类错误重连也不会好，
      // 直接把中继给出的中文原因显示出来，避免无限重连掩盖真正的问题。
      if (ev.code === 1008) {
        setFatal(lastServerErrorRef.current || "鉴权失败：请核对设备接入码与会话绑定关系");
        return;
      }
      reconnectTimer.current = window.setTimeout(connect, 3000);
    };

    ws.onerror = () => {
      // close 事件会触发重连
    };
  }, [sessionCode, effectiveDeviceId, disabled]);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimer.current) window.clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
    };
  }, [connect]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setFps(frameCountRef.current);
      frameCountRef.current = 0;
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const send = useCallback((msg: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || state !== "online") {
      setLastAck("客户机 Agent 不在线，指令未发送");
      return;
    }
    ws.send(JSON.stringify(msg));
  }, [state]);

  /** 把画面坐标换算成客户机屏幕坐标 */
  const toScreen = (clientX: number, clientY: number) => {
    const img = imgRef.current;
    if (!img || !frame) return { x: 0, y: 0 };
    const rect = img.getBoundingClientRect();
    const x = Math.round(((clientX - rect.left) / rect.width) * frame.w);
    const y = Math.round(((clientY - rect.top) / rect.height) * frame.h);
    return { x: Math.max(0, x), y: Math.max(0, y) };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLImageElement>) => {
    if (disabled || state !== "online" || e.button !== 0) return;
    const { x, y } = toScreen(e.clientX, e.clientY);
    dragRef.current = true;
    send({ type: "mouse_down", button: "left", x, y, screenWidth: frame?.w, screenHeight: frame?.h });
  };

  const onPointerMove = (e: React.PointerEvent<HTMLImageElement>) => {
    if (!dragRef.current || disabled || state !== "online") return;
    const { x, y } = toScreen(e.clientX, e.clientY);
    send({ type: "mouse_move", x, y, screenWidth: frame?.w, screenHeight: frame?.h });
  };

  const onPointerUp = (e: React.PointerEvent<HTMLImageElement>) => {
    if (!dragRef.current || disabled || state !== "online") return;
    dragRef.current = false;
    const { x, y } = toScreen(e.clientX, e.clientY);
    send({ type: "mouse_up", button: "left", x, y, screenWidth: frame?.w, screenHeight: frame?.h });
  };

  const onClick = (e: React.MouseEvent<HTMLImageElement>) => {
    if (disabled || state !== "online") return;
    const { x, y } = toScreen(e.clientX, e.clientY);
    send({ type: "mouse_click", button: "left", x, y, screenWidth: frame?.w, screenHeight: frame?.h });
  };

  const onWheel = (e: React.WheelEvent<HTMLImageElement>) => {
    if (disabled || state !== "online") return;
    send({ type: "wheel", delta: e.deltaY > 0 ? -120 : 120 });
  };

  const stateLabel =
    state === "online" ? `Agent 在线 · ${fps} fps`
      : state === "agent-offline" ? "已连接，等待客户机 Agent"
        : state === "connecting" ? "正在连接..." : "连接断开，重试中";

  if (!deviceId && !sessionCode) {
    return (
      <Card className="p-5">
        <h3 className="flex items-center gap-2 font-black text-slate-950">
          <MousePointer2 className="h-5 w-5 text-brand-600" />
          远程控制
        </h3>
        <p className="mt-3 text-sm leading-6 text-slate-500">
          本次会话未绑定设备。请先在“设备”页面建档并绑定，才能在客户机部署 Agent 后进行远程控制。
        </p>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-4">
        <MousePointer2 className="h-5 w-5 text-brand-600" />
        <h3 className="font-black text-slate-950">远程控制</h3>
        <span className="ml-1 text-xs font-semibold text-slate-400">{deviceName ?? deviceId ?? sessionCode}</span>
        <span
          className={cn(
            "ml-auto inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold",
            state === "online"
              ? "bg-emerald-50 text-emerald-700"
              : state === "connecting"
                ? "bg-amber-50 text-amber-700"
                : "bg-slate-100 text-slate-600",
          )}
        >
          {state === "online" ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          {stateLabel}
        </span>
        <button
          type="button"
          onClick={() => { wsRef.current?.close(); connect(); }}
          className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100"
          title="重新连接"
        >
          <Unplug className="h-4 w-4" />
        </button>
      </div>

      {/* 会话未绑定设备时：让管理员选设备，并直接给出该设备的接入码，避免填错 */}
      {!deviceId && deviceOptions.length > 0 && (
        <div className="space-y-2 border-b border-slate-100 bg-amber-50/60 px-5 py-3.5">
          <p className="text-xs font-bold text-amber-900">
            本次会话未绑定设备。请选择要控制的设备，并让客户机 Agent 填写下方接入码：
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={pickedDeviceId}
              onChange={(e) => setPickedDeviceId(e.target.value)}
              className="h-9 w-auto min-w-48 text-sm"
            >
              {deviceOptions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
            {pickedDevice && (
              <>
                <code className="rounded-lg bg-white px-2.5 py-1.5 font-mono text-sm font-black tracking-wider text-slate-900 ring-1 ring-inset ring-amber-200">
                  {pickedDevice.enrollmentCode}
                </code>
                <CopyButton value={pickedDevice.enrollmentCode} label="复制接入码" />
              </>
            )}
          </div>
          <p className="text-[11px] leading-5 text-amber-800">
            注意：Agent 要填的是这个 <b>EN- 开头的设备接入码</b>，不是地址栏里的 6 位协助码。
          </p>
        </div>
      )}

      {fatal && (
        <div className="border-b border-rose-100 bg-rose-50 px-5 py-3 text-xs leading-6 text-rose-700">
          <b>无法进入远程控制房间：</b>
          {fatal}
        </div>
      )}

      <div className="relative aspect-video overflow-hidden bg-navy-950">
        {frame ? (
          <img
            ref={imgRef}
            src={frame.dataUrl}
            alt="客户机屏幕"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onClick={onClick}
            onWheel={onWheel}
            draggable={false}
            className={cn("h-full w-full object-contain", state === "online" && "cursor-crosshair")}
          />
        ) : (
          <div className="grid h-full place-items-center p-6 text-center">
            <div>
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl border border-white/10 bg-white/5">
                <MousePointer2 className="h-8 w-8 text-slate-400" />
              </div>
              <p className="mt-4 text-sm font-bold text-slate-300">等待客户机 Agent 上线</p>
              <p className="mt-2 text-xs leading-6 text-slate-500">
                请在客户机运行 RemoteAgent.exe，填写上方显示的设备接入码（EN- 开头）；
                上线后画面将实时出现在这里。
              </p>
            </div>
          </div>
        )}
        {frame && (
          <div className="pointer-events-none absolute left-3 top-3 rounded-lg bg-black/60 px-2.5 py-1 text-xs font-bold text-white">
            {frame.w} × {frame.h} · 点击/拖动画面操作客户机
          </div>
        )}
      </div>

      {lastAck && (
        <div className="border-b border-slate-100 bg-slate-50 px-5 py-2 text-xs text-slate-500">
          最近操作：{lastAck}
        </div>
      )}

      <div className="space-y-4 p-5">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Keyboard className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && text.trim()) {
                  send({ type: "key_input", text });
                  setText("");
                }
              }}
              placeholder="输入文本，回车发送到客户机"
              className="pl-9"
              disabled={disabled || state !== "online"}
            />
          </div>
          <Button
            size="sm"
            disabled={disabled || state !== "online" || !text.trim()}
            onClick={() => { send({ type: "key_input", text }); setText(""); }}
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>

        <div>
          <p className="mb-2 text-xs font-bold text-slate-500">组合热键</p>
          <div className="flex flex-wrap gap-2">
            {[
              { label: "Ctrl+C", keys: "ctrl+c" },
              { label: "Ctrl+V", keys: "ctrl+v" },
              { label: "Alt+Tab", keys: "alt+tab" },
              { label: "Win", keys: "win" },
              { label: "Enter", keys: "enter" },
              { label: "Esc", keys: "esc" },
            ].map((h) => (
              <Button
                key={h.keys}
                size="sm"
                variant="secondary"
                disabled={disabled || state !== "online"}
                onClick={() => send({ type: "hotkey", keys: h.keys })}
              >
                {h.label}
              </Button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-bold text-slate-500">
            命令执行（需客户机 Agent 启用 -AllowExec）
          </p>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Terminal className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && command.trim() && allowExec) {
                    send({ type: "exec_command", command });
                  }
                }}
                placeholder="例如：ipconfig"
                className="pl-9 font-mono text-xs"
                disabled={disabled || state !== "online" || !allowExec}
              />
            </div>
            <Button
              size="sm"
              variant="secondary"
              disabled={disabled || state !== "online" || !command.trim() || !allowExec}
              onClick={() => send({ type: "exec_command", command })}
            >
              执行
            </Button>
          </div>
          <label className="mt-2 flex items-center gap-2 text-xs text-slate-500">
            <input
              type="checkbox"
              checked={allowExec}
              onChange={(e) => setAllowExec(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            我确认需要执行命令（操作风险自负）
          </label>
        </div>
      </div>
    </Card>
  );
}
