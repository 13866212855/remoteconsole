"use client";

import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Cpu,
  Download,
  Maximize2,
  MonitorPlay,
  MousePointer2,
  PhoneOff,
  ShieldAlert,
  ShieldCheck,
  User,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { SessionStatusBadge } from "@/components/badges";
import SessionChat from "@/components/SessionChat";
import RemoteControlPanel from "@/components/RemoteControlPanel";
import { Button, Card, CopyButton, Notice } from "@/components/ui";
import { useSignalingRoom } from "@/hooks/useSignalingRoom";
import { auditActionLabels } from "@/lib/labels";
import type {
  AuditEventDTO,
  SessionDetailsDTO,
  SignalMessageDTO,
} from "@/lib/session-types";
import { cn, formatFullDateTime } from "@/lib/utils";

const iceLabels: Record<string, string> = {
  new: "初始化",
  checking: "打洞/检测中",
  connected: "已连接",
  completed: "已完成",
  disconnected: "连接断开",
  failed: "连接失败",
  closed: "已关闭",
};

export default function AdminSession({
  code,
  initialSession,
  initialMessages,
  initialEvents,
}: {
  code: string;
  initialSession: SessionDetailsDTO;
  initialMessages: SignalMessageDTO[];
  initialEvents: AuditEventDTO[];
}) {
  const { session, messages, sendSignal, patchSession } = useSignalingRoom(
    code,
    initialSession,
    initialMessages,
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const processedIdsRef = useRef<Set<string>>(new Set());

  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [iceState, setIceState] = useState("new");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [controlSent, setControlSent] = useState(false);
  const [origin, setOrigin] = useState("");

  useEffect(() => setOrigin(window.location.origin), []);

  const ended = ["ended", "declined", "expired"].includes(session.status);
  const inviteUrl = origin ? `${origin}/join/${code}` : `/join/${code}`;
  const events = session.events ?? initialEvents;
  const lastControlAck = [...messages].reverse().find((message) => message.kind === "control-ack");

  const ensurePeer = useCallback(() => {
    if (pcRef.current) return pcRef.current;

    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
      ],
      bundlePolicy: "max-bundle",
    });

    pc.onicecandidate = (event) => {
      if (!event.candidate) return;
      void sendSignal("admin", "ice-candidate", {
        candidate: event.candidate.toJSON(),
      }).catch(() => undefined);
    };

    pc.ontrack = (event) => {
      const stream =
        event.streams[0] ??
        new MediaStream(event.track ? [event.track] : []);
      setRemoteStream(stream);
      if (videoRef.current) videoRef.current.srcObject = stream;
    };

    pc.onconnectionstatechange = () => {
      setIceState(pc.connectionState);
    };

    pcRef.current = pc;
    setIceState(pc.connectionState);
    return pc;
  }, [sendSignal]);

  const handleGuestMessage = useCallback(
    async (message: SignalMessageDTO) => {
      const pc = ensurePeer();
      try {
        if (message.kind === "offer" && message.payload.sdp) {
          await pc.setRemoteDescription(
            new RTCSessionDescription(message.payload.sdp),
          );
          const pending = pendingCandidatesRef.current;
          while (pending.length > 0) {
            const candidate = pending.shift();
            if (candidate) {
              await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined);
            }
          }
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (pc.localDescription) {
            await sendSignal("admin", "answer", {
              sdp: pc.localDescription.toJSON(),
            });
          }
        }

        if (message.kind === "ice-candidate" && message.payload.candidate) {
          const candidate = new RTCIceCandidate(message.payload.candidate);
          if (pc.remoteDescription) {
            await pc.addIceCandidate(candidate).catch(() => undefined);
          } else {
            pendingCandidatesRef.current.push(message.payload.candidate);
          }
        }
      } catch (caught) {
        console.error("WebRTC signaling error", caught);
        setError("WebRTC 协商出现异常，可让来访者刷新邀请页后重新共享屏幕。");
      }
    },
    [ensurePeer, sendSignal],
  );

  useEffect(() => {
    ensurePeer();
    return () => {
      pcRef.current?.close();
      pcRef.current = null;
    };
  }, [ensurePeer]);

  useEffect(() => {
    for (const message of messages) {
      if (processedIdsRef.current.has(message.id)) continue;
      processedIdsRef.current.add(message.id);
      if (message.sender !== "guest") continue;
      void handleGuestMessage(message);
    }
  }, [messages, handleGuestMessage]);

  useEffect(() => {
    if (!ended) return;
    pcRef.current?.close();
    pcRef.current = null;
    setRemoteStream(null);
  }, [ended]);

  async function sendChat(text: string) {
    await sendSignal("admin", "chat", {
      text,
      at: new Date().toISOString(),
    });
  }

  async function requestControl() {
    setBusy(true);
    setError(null);
    try {
      await sendSignal("admin", "control-request", {
        message: "管理员请求发送控制事件（演示信令通道）",
        at: new Date().toISOString(),
      });
      await patchSession({
        auditAction: "control_requested",
        actor: "管理员",
        auditMessage: "管理员发送控制请求；浏览器沙箱内不能直接控制操作系统，系统级控制需 Agent。",
      });
      setControlSent(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "控制请求发送失败");
    } finally {
      setBusy(false);
    }
  }

  async function endSession() {
    if (!window.confirm("确定结束本次协助会话吗？对方的屏幕共享和信令通道将停止。")) return;
    setBusy(true);
    try {
      await patchSession({
        status: "ended",
        auditAction: "session_ended",
        actor: "管理员",
        auditMessage: "管理员在控制台结束协助会话。",
      });
      pcRef.current?.close();
      pcRef.current = null;
      setRemoteStream(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "结束会话失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link
          href="/sessions"
          className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-bold text-slate-600 transition hover:bg-white hover:text-slate-950"
        >
          <ArrowLeft className="h-4.5 w-4.5" />
          返回会话列表
        </Link>
        <div className="flex items-center gap-2">
          <a
            href="/downloads/RemoteAgent.exe"
            download
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-brand-200 bg-brand-50 px-3.5 text-sm font-bold text-brand-700 transition hover:bg-brand-100"
            title="下载客户机原生 Agent（Windows x64）"
          >
            <Download className="h-4 w-4" />
            下载 Agent
          </a>
          <Link
            href={`/join/${code}`}
            target="_blank"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-bold text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            来访者页面
            <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      <Card className="animate-fade-up p-5 sm:p-6">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <SessionStatusBadge status={session.status} />
              <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-xs font-black tracking-[0.18em] text-slate-700">
                {session.code}
              </span>
              {session.consent && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 ring-1 ring-inset ring-emerald-600/15">
                  <ShieldCheck className="h-3.5 w-3.5" />已授权
                </span>
              )}
            </div>
            <h1 className="mt-3 text-2xl font-black tracking-[-0.03em] text-slate-950 sm:text-3xl">
              {session.title}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <User className="h-4 w-4 text-slate-400" />
                {session.guestName ?? "未填写来访者"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Cpu className="h-4 w-4 text-slate-400" />
                {session.device?.name ?? "未绑定设备"}
                {session.device?.ipAddress ? ` · ${session.device.ipAddress}` : ""}
              </span>
            </div>
            {session.purpose && <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-500">{session.purpose}</p>}
          </div>

          <div className="flex shrink-0 flex-col gap-2 sm:flex-row xl:flex-col">
            <CopyButton value={inviteUrl} label="复制邀请链接" className="h-11" />
            <Button variant="danger" onClick={endSession} disabled={busy || ended} className="h-11">
              <PhoneOff className="h-4.5 w-4.5" />
              结束会话
            </Button>
          </div>
        </div>
      </Card>

      {error && (
        <Notice tone="red">
          <ShieldAlert className="mt-0.5 h-4.5 w-4.5 shrink-0" />
          {error}
        </Notice>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_390px]">
        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3.5 sm:px-5">
              <div className="flex items-center gap-2 text-sm font-black text-slate-950">
                <MonitorPlay className="h-5 w-5 text-brand-600" />
                远程屏幕
              </div>
              <span
                className={cn(
                  "rounded-full px-2.5 py-1 text-xs font-bold ring-1 ring-inset",
                  remoteStream
                    ? "bg-emerald-50 text-emerald-700 ring-emerald-600/15"
                    : "bg-amber-50 text-amber-800 ring-amber-600/20",
                )}
              >
                {remoteStream ? "正在接收画面" : "等待来访者共享"}
              </span>
              <span className="hidden text-xs font-semibold text-slate-400 sm:inline">
                连接：{iceLabels[iceState] ?? iceState}
              </span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  const el = videoRef.current;
                  if (!el) return;
                  if (document.fullscreenElement) {
                    void document.exitFullscreen();
                  } else {
                    void el.requestFullscreen?.();
                  }
                }}
                disabled={!remoteStream}
                title="全屏查看画面"
                className="ml-auto"
              >
                <Maximize2 className="h-4 w-4" />
                全屏
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={requestControl}
                disabled={busy || ended}
              >
                <MousePointer2 className="h-4 w-4" />
                请求控制
              </Button>
            </div>

            <div className="relative aspect-video overflow-hidden bg-navy-950">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={cn(
                  "h-full w-full object-contain transition-opacity duration-500",
                  remoteStream ? "opacity-100" : "opacity-0",
                )}
              />

              {!remoteStream && !ended && (
                <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(circle_at_50%_20%,rgba(47,124,246,0.22),transparent_45%),linear-gradient(135deg,#07111f,#10213a)] p-6">
                  <div className="max-w-lg text-center text-white">
                    <div className="relative mx-auto grid h-20 w-20 place-items-center rounded-[1.75rem] border border-white/15 bg-white/10 shadow-2xl backdrop-blur">
                      <MonitorPlay className="h-10 w-10 text-cyan-200" />
                      <span className="absolute -right-1 -top-1 h-4 w-4 rounded-full border-4 border-navy-950 bg-amber-400" />
                    </div>
                    <h2 className="mt-6 text-2xl font-black tracking-tight">等待老师打开邀请页并共享屏幕</h2>
                    <p className="mx-auto mt-3 max-w-md text-sm leading-7 text-slate-300">
                      把邀请链接发送给教室电脑前的老师。对方点击“同意并进入”，再选择浏览器中的“共享屏幕”，
                      画面会通过 WebRTC 加密通道传输到这里。
                    </p>
                    <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
                      <Link
                        href={`/join/${code}`}
                        target="_blank"
                        className="inline-flex h-11 items-center justify-center gap-2 rounded-2xl bg-white px-5 text-sm font-black text-navy-950 transition hover:bg-slate-100"
                      >
                        打开来访者页面
                        <ArrowUpRight className="h-4 w-4" />
                      </Link>
                      <CopyButton value={inviteUrl} label="复制邀请链接" className="!h-11 !bg-white/10 !text-white hover:!bg-white/20" />
                    </div>
                  </div>
                </div>
              )}

              {remoteStream && (
                <div className="pointer-events-none absolute left-4 top-4 inline-flex items-center gap-2 rounded-full bg-black/55 px-3 py-1.5 text-xs font-bold text-white backdrop-blur">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
                  LIVE · 来访者屏幕（只读观看）
                </div>
              )}

              {ended && (
                <div className="absolute inset-0 grid place-items-center bg-navy-950/85 p-6 text-center text-white backdrop-blur">
                  <div>
                    <PhoneOff className="mx-auto h-12 w-12 text-slate-400" />
                    <h2 className="mt-4 text-2xl font-black">本次协助已结束</h2>
                    <p className="mt-2 text-sm text-slate-400">共享通道已关闭，审计记录仍保留在下方。</p>
                    <Link href="/sessions" className="mt-6 inline-flex h-11 items-center rounded-2xl bg-brand-600 px-5 text-sm font-bold">
                      返回会话列表
                    </Link>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-start gap-2.5 border-t border-amber-100 bg-amber-50 px-5 py-3.5 text-xs leading-6 text-amber-900">
              <ShieldAlert className="mt-0.5 h-4.5 w-4.5 shrink-0" />
              <p>
                当前 WebRTC 通道是<b>只读屏幕协助</b>：可实时观看、聊天和发送控制请求信令。浏览器安全沙箱不允许网页直接控制对方操作系统；
                若要远程移动鼠标键盘、静默安装软件或执行重启，请在教室机部署经签名和授权的 Agent，或接入学校已有的 RustDesk / MeshCentral / 域运维平台。
              </p>
            </div>
          </Card>

          {(controlSent || lastControlAck) && (
            <Card className="border-brand-100 bg-brand-50/70 p-4">
              <div className="flex items-start gap-3">
                <MousePointer2 className="mt-0.5 h-5 w-5 shrink-0 text-brand-700" />
                <div className="min-w-0 text-sm">
                  <p className="font-black text-brand-950">控制通道协商</p>
                  <p className="mt-1 leading-6 text-brand-900/75">
                    {lastControlAck
                      ? `来访者端已确认请求：${lastControlAck.payload.text ?? "网页控制信令已到达"}`
                      : "控制请求已通过信令通道发送，等待来访者页面确认。"}
                  </p>
                </div>
                {lastControlAck && <CheckCircle2 className="ml-auto h-5 w-5 shrink-0 text-emerald-600" />}
              </div>
            </Card>
          )}

          <RemoteControlPanel
            sessionCode={code}
            deviceId={session.device?.id ?? session.deviceId ?? null}
            deviceName={session.device?.name}
            disabled={ended}
          />
        </div>

        <div className="space-y-6">
          <Card className="flex h-[560px] flex-col overflow-hidden">
            <SessionChat messages={messages} currentSender="admin" onSend={sendChat} disabled={ended} />
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              <h3 className="font-black text-slate-950">会话审计</h3>
              <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-500">
                {events.length}
              </span>
            </div>
            <div className="max-h-80 space-y-4 overflow-y-auto p-5">
              {events.map((event) => (
                <div key={event.id} className="flex gap-3">
                  <div className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-500 ring-4 ring-brand-50" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900">
                      {auditActionLabels[event.action] ?? event.action}
                      <span className="ml-2 text-xs font-medium text-slate-400">{event.actor}</span>
                    </p>
                    {event.message && <p className="mt-0.5 text-xs leading-5 text-slate-600">{event.message}</p>}
                    <p className="mt-1 text-[11px] text-slate-400">{formatFullDateTime(event.createdAt)}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
