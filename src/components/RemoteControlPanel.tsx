"use client";

import { useEffect, useRef, useState } from "react";
import { Keyboard, MousePointer2, RefreshCw, Send, Terminal } from "lucide-react";
import { Button, Card, Input } from "@/components/ui";
import { cn } from "@/lib/utils";

type ScreenData = {
  imageBase64: string;
  screenWidth: number;
  screenHeight: number;
  updatedAt: string;
};

/**
 * 远程控制面板：轮询 Agent 上传的屏幕截图，点击画面发送鼠标事件，
 * 通过键盘输入框 / 热键 / 命令框下发任务到客户机 Agent。
 * 仅在客户机部署 remote-agent.ps1 且在线时可用。
 */
export default function RemoteControlPanel({
  deviceId,
  deviceName,
  disabled,
}: {
  deviceId: string | null;
  deviceName?: string | null;
  disabled?: boolean;
}) {
  const [screen, setScreen] = useState<ScreenData | null>(null);
  const [status, setStatus] = useState<string>("等待 Agent 上线");
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [command, setCommand] = useState("");
  const imgRef = useRef<HTMLImageElement | null>(null);

  const fetchScreen = async () => {
    if (!deviceId) return;
    try {
      const res = await fetch(`/api/devices/${deviceId}/screen`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { screen: ScreenData | null };
      setScreen(data.screen);
      if (data.screen) {
        const age = Math.round((Date.now() - new Date(data.screen.updatedAt).getTime()) / 1000);
        setStatus(age <= 8 ? `在线 · ${age} 秒前更新` : `可能离线 · ${age} 秒前更新`);
      } else {
        setStatus("等待 Agent 上传首帧");
      }
    } catch {
      setStatus("读取截图失败");
    }
  };

  useEffect(() => {
    void fetchScreen();
    const timer = window.setInterval(() => void fetchScreen(), 1500);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceId]);

  const sendJob = async (type: string, payload: Record<string, unknown>, successMsg: string) => {
    if (!deviceId || disabled) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/devices/${deviceId}/jobs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, title: successMsg, payload, requestedBy: "运维管理员" }),
      });
      if (!res.ok) throw new Error("下发失败");
      setStatus(successMsg + "（已下发）");
    } catch {
      setStatus("任务下发失败，请检查设备是否在线");
    } finally {
      setBusy(false);
    }
  };

  const handleImageClick = (event: React.MouseEvent<HTMLImageElement>) => {
    if (!screen || !imgRef.current || disabled || busy) return;
    const rect = imgRef.current.getBoundingClientRect();
    const x = Math.round(((event.clientX - rect.left) / rect.width) * screen.screenWidth);
    const y = Math.round(((event.clientY - rect.top) / rect.height) * screen.screenHeight);
    void sendJob(
      "mouse_click",
      { x, y, screenWidth: screen.screenWidth, screenHeight: screen.screenHeight, button: "left" },
      `鼠标点击 (${x},${y})`,
    );
  };

  if (!deviceId) {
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
      <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
        <MousePointer2 className="h-5 w-5 text-brand-600" />
        <h3 className="font-black text-slate-950">远程控制</h3>
        <span className="ml-1 text-xs font-semibold text-slate-400">{deviceName ?? deviceId}</span>
        <span
          className={cn(
            "ml-auto inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold",
            status.startsWith("在线")
              ? "bg-emerald-50 text-emerald-700"
              : "bg-slate-100 text-slate-600",
          )}
        >
          <span className={cn("h-2 w-2 rounded-full", status.startsWith("在线") ? "bg-emerald-500" : "bg-slate-400")} />
          {status}
        </span>
        <button
          type="button"
          onClick={() => void fetchScreen()}
          className="ml-1 rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100"
          title="刷新截图"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      <div className="relative aspect-video overflow-hidden bg-navy-950">
        {screen ? (
          <img
            ref={imgRef}
            src={`data:image/jpeg;base64,${screen.imageBase64}`}
            alt="客户机屏幕"
            onClick={handleImageClick}
            className={cn("h-full w-full object-contain", !disabled && "cursor-crosshair")}
          />
        ) : (
          <div className="grid h-full place-items-center p-6 text-center">
            <div>
              <MonitorEmpty />
              <p className="mt-4 text-sm font-bold text-slate-300">等待客户机 Agent 上传屏幕</p>
              <p className="mt-2 text-xs leading-6 text-slate-500">
                请在客户机以 HTTPS 地址运行 remote-agent.ps1，并填写正确的接入码。
              </p>
            </div>
          </div>
        )}
        {screen && (
          <div className="pointer-events-none absolute left-3 top-3 rounded-lg bg-black/60 px-2.5 py-1 text-xs font-bold text-white backdrop-blur">
            {screen.screenWidth} × {screen.screenHeight} · 点击画面发送鼠标事件
          </div>
        )}
      </div>

      <div className="space-y-4 p-5">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Keyboard className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && text.trim()) {
                  void sendJob("key_input", { text }, `输入文本`);
                  setText("");
                }
              }}
              placeholder="输入文本，回车发送到客户机"
              className="pl-9"
              disabled={disabled || busy}
            />
          </div>
          <Button
            size="sm"
            disabled={disabled || busy || !text.trim()}
            onClick={() => {
              void sendJob("key_input", { text }, `输入文本`);
              setText("");
            }}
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
                disabled={disabled || busy}
                onClick={() => void sendJob("hotkey", { keys: h.keys }, `热键 ${h.label}`)}
              >
                {h.label}
              </Button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-bold text-slate-500">命令执行（需 Agent 启用 -AllowExec）</p>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Terminal className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                placeholder="例如：ipconfig"
                className="pl-9 font-mono text-xs"
                disabled={disabled || busy}
              />
            </div>
            <Button
              size="sm"
              variant="secondary"
              disabled={disabled || busy || !command.trim()}
              onClick={() => void sendJob("exec_command", { command }, `命令：${command}`)}
            >
              执行
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

function MonitorEmpty() {
  return (
    <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl border border-white/10 bg-white/5">
      <MousePointer2 className="h-8 w-8 text-slate-400" />
    </div>
  );
}
