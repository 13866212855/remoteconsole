"use client";

import {
  ArrowRight,
  CheckCircle2,
  Lock,
  MonitorPlay,
  PhoneOff,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User,
  Video,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import SessionChat from "@/components/SessionChat";
import { SessionStatusBadge } from "@/components/badges";
import { Button, Card, Field, Input, Notice } from "@/components/ui";
import { useSignalingRoom } from "@/hooks/useSignalingRoom";
import type {
  SessionDetailsDTO,
  SignalMessageDTO,
} from "@/lib/session-types";
import { cn, formatFullDateTime } from "@/lib/utils";

export default function GuestSession({
  code,
  initialSession,
  initialMessages,
}: {
  code: string;
  initialSession: SessionDetailsDTO;
  initialMessages: SignalMessageDTO[];
}) {
  const { session, messages, sendSignal, patchSession } = useSignalingRoom(
    code,
    initialSession,
    initialMessages,
  );

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const processedIdsRef = useRef<Set<string>>(new Set());

  const [name, setName] = useState(initialSession.guestName ?? "");
  const [agreed, setAgreed] = useState(initialSession.consent);
  const [joining, setJoining] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [sharing, setSharing] = useState(false);
  const [busyShare, setBusyShare] = useState(false);
  // 默认隐藏本地实时预览：若把预览显示在页面上再共享整个屏幕，
  // 预览画面会被再次捕获，形成"屏幕套屏幕"的无限递归镜像。
  const [showLocalPreview, setShowLocalPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [controlRequest, setControlRequest] = useState<SignalMessageDTO | null>(null);
  const [iceState, setIceState] = useState("new");

  const [shareDiag, setShareDiag] = useState<{
    ready: boolean;
    reason: "insecure" | "unsupported" | null;
  }>({ ready: true, reason: null });

  useEffect(() => {
    const secure = typeof window !== "undefined" && window.isSecureContext;
    const hasApi =
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getDisplayMedia);
    setShareDiag({
      ready: secure && hasApi,
      reason: !secure ? "insecure" : !hasApi ? "unsupported" : null,
    });
  }, []);

  const unavailable = ["ended", "declined", "expired"].includes(session.status);
  const supported = shareDiag.ready;
  const shareHint =
    shareDiag.reason === "insecure"
      ? "当前通过 http://局域网IP 访问，浏览器视为“非安全上下文”，已禁用屏幕共享。请改用 https:// 访问（本机可用 localhost）；临时验证可在 Chrome/Edge 打开 chrome://flags/#unsafely-treat-insecure-origin-as-secure，把本页地址加入白名单后重启浏览器。"
      : "当前浏览器或设备不支持 getDisplayMedia 屏幕共享，请使用最新版 Edge / Chrome / Firefox，并通过 HTTPS 或 localhost 访问。";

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
      void sendSignal("guest", "ice-candidate", {
        candidate: event.candidate.toJSON(),
      }).catch(() => undefined);
    };
    pc.onconnectionstatechange = () => setIceState(pc.connectionState);

    pcRef.current = pc;
    setIceState(pc.connectionState);
    return pc;
  }, [sendSignal]);

  const handleAdminMessage = useCallback(
    async (message: SignalMessageDTO) => {
      const pc = ensurePeer();
      try {
        if (message.kind === "answer" && message.payload.sdp) {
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
        }

        if (message.kind === "ice-candidate" && message.payload.candidate) {
          const candidate = new RTCIceCandidate(message.payload.candidate);
          if (pc.remoteDescription) {
            await pc.addIceCandidate(candidate).catch(() => undefined);
          } else {
            pendingCandidatesRef.current.push(message.payload.candidate);
          }
        }

        if (message.kind === "control-request") {
          setControlRequest(message);
        }
      } catch (caught) {
        console.error("Guest WebRTC error", caught);
        setError("屏幕共享协商失败，请停止共享后重新尝试，或更换最新版 Edge/Chrome。");
      }
    },
    [ensurePeer],
  );

  useEffect(() => {
    for (const message of messages) {
      if (processedIdsRef.current.has(message.id)) continue;
      processedIdsRef.current.add(message.id);
      if (message.sender !== "admin") continue;
      void handleAdminMessage(message);
    }
  }, [messages, handleAdminMessage]);

  useEffect(() => {
    if (!unavailable) return;
    localStream?.getTracks().forEach((track) => track.stop());
    pcRef.current?.close();
    pcRef.current = null;
    setLocalStream(null);
    setSharing(false);
  }, [unavailable, localStream]);

  async function acceptConsent() {
    if (!name.trim() || !agreed || joining) return;
    setJoining(true);
    setError(null);
    try {
      await patchSession({
        guestName: name.trim(),
        consent: true,
        status: "consented",
        actor: "来访者",
        auditAction: "consent_granted",
        auditMessage: `${name.trim()} 已阅读协助说明并明确授权加入会话。`,
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "加入失败，请检查网络后重试。");
    } finally {
      setJoining(false);
    }
  }

  async function startScreenShare() {
    setError(null);
    if (!supported) {
      setError(shareHint);
      return;
    }

    setBusyShare(true);
    try {
      // selfBrowserSurface=exclude：支持的浏览器（Chrome/Edge）会自动排除当前标签页，
      // 避免共享画面里再次出现本页面导致的无限镜像。不支持的浏览器会忽略该参数。
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 24, max: 30 },
          // @ts-expect-error 实验性约束，部分浏览器类型定义尚未包含
          selfBrowserSurface: "exclude",
        },
        audio: false,
      });

      setLocalStream(stream);
      setShowLocalPreview(false);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
        await localVideoRef.current.play().catch(() => undefined);
      }

      const pc = ensurePeer();
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (pc.localDescription) {
        await sendSignal("guest", "offer", { sdp: pc.localDescription.toJSON() });
      }

      await patchSession({
        screenShared: true,
        status: "active",
        actor: "来访者",
        auditAction: "screen_shared",
        auditMessage: `${name.trim() || "来访者"} 已开始屏幕共享。`,
      });
      setSharing(true);

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          stream.getTracks().forEach((track) => track.stop());
          pcRef.current?.close();
          pcRef.current = null;
          setLocalStream(null);
          setSharing(false);
          setShowLocalPreview(false);
          void patchSession({
            screenShared: false,
            actor: "来访者",
            auditAction: "screen_stopped",
            auditMessage: "浏览器原生屏幕共享已停止。",
          }).catch(() => undefined);
        };
      }
    } catch (caught) {
      const errorName = caught instanceof DOMException ? caught.name : "";
      if (errorName === "NotAllowedError") {
        setError("你取消了屏幕共享授权。需要重新点击“开始共享”并在浏览器弹窗中选择屏幕。");
      } else {
        setError(caught instanceof Error ? caught.message : "无法启动屏幕共享。");
      }
    } finally {
      setBusyShare(false);
    }
  }

  async function stopSharing() {
    localStream?.getTracks().forEach((track) => track.stop());
    pcRef.current?.close();
    pcRef.current = null;
    pendingCandidatesRef.current = [];
    setLocalStream(null);
    setSharing(false);
    setShowLocalPreview(false);
    await patchSession({
      screenShared: false,
      actor: "来访者",
      auditAction: "screen_stopped",
      auditMessage: "来访者在页面中停止屏幕共享。",
    }).catch(() => undefined);
  }

  async function endSession() {
    if (!window.confirm("确定退出并结束本次协助吗？")) return;
    await stopSharing();
    await patchSession({
      status: "ended",
      actor: "来访者",
      auditAction: "session_ended",
      auditMessage: "来访者主动结束协助会话。",
    }).catch(() => undefined);
  }

  async function acknowledgeControl() {
    await sendSignal("guest", "control-ack", {
      acknowledged: true,
      text: "来访者已确认：网页通道用于屏幕观看与沟通；系统级控制需要已授权 Agent。",
    }).catch(() => undefined);
    setControlRequest(null);
  }

  async function sendChat(text: string) {
    await sendSignal("guest", "chat", {
      text,
      at: new Date().toISOString(),
    });
  }

  return (
    <main className="relative min-h-screen overflow-hidden">
      <div className="bg-grid-light pointer-events-none absolute inset-0 [mask-image:radial-gradient(circle_at_50%_0%,black,transparent_72%)]" />
      <div className="pointer-events-none absolute -top-32 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-brand-500/15 blur-3xl" />

      <div className="relative mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 py-5 sm:px-6 lg:py-9">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-brand-600 to-cyan-400 text-white shadow-lg">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-black tracking-tight text-slate-950">校园远程协助 · 来访者入口</p>
              <p className="text-xs text-slate-500">Consent-first remote support</p>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-2xl border border-slate-200/80 bg-white/80 px-3.5 py-2 shadow-sm backdrop-blur">
            <span className="text-xs font-bold text-slate-500">协助码</span>
            <span className="font-mono text-lg font-black tracking-[0.2em] text-navy-950">{code}</span>
            <SessionStatusBadge status={session.status} />
          </div>
        </header>

        {unavailable ? (
          <div className="grid flex-1 place-items-center py-12">
            <Card className="w-full max-w-xl p-8 text-center sm:p-12">
              <div className="mx-auto grid h-18 w-18 place-items-center rounded-[1.75rem] bg-slate-100 p-5 text-slate-500">
                <PhoneOff className="h-9 w-9" />
              </div>
              <h1 className="mt-6 text-3xl font-black tracking-tight text-slate-950">
                此协助会话{session.status === "declined" ? "已被拒绝" : "已结束或过期"}
              </h1>
              <p className="mx-auto mt-3 max-w-md text-sm leading-7 text-slate-600">
                屏幕共享和消息通道已经关闭。如果仍需要 IT 老师协助，请联系管理员重新生成邀请码。
              </p>
              <Link
                href="/"
                className="mt-7 inline-flex h-11 items-center justify-center rounded-2xl bg-brand-600 px-5 text-sm font-bold text-white"
              >
                返回控制台首页
              </Link>
            </Card>
          </div>
        ) : !session.consent ? (
          <div className="grid flex-1 items-center gap-6 py-8 lg:grid-cols-[minmax(0,1.05fr)_430px] lg:py-12">
            <section className="animate-fade-up relative overflow-hidden rounded-[2rem] bg-navy-950 p-7 text-white shadow-2xl sm:p-10">
              <div className="bg-grid-dark absolute inset-0 opacity-55" />
              <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-500/25 blur-3xl" />
              <div className="relative">
                <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/10 px-3 py-1.5 text-xs font-bold text-cyan-100">
                  <Sparkles className="h-3.5 w-3.5" />
                  无需安装软件，先通过浏览器完成授权协助
                </div>
                <h1 className="text-balance mt-6 text-4xl font-black leading-[1.08] tracking-[-0.04em] sm:text-5xl">
                  你好，老师。
                  <br />
                  请确认本次远程协助。
                </h1>
                <p className="mt-5 max-w-xl text-sm leading-7 text-slate-300 sm:text-base">
                  管理员将在你授权后看到你选择共享的浏览器屏幕。你可以随时停止共享或退出会话；
                  整个过程会记录授权、加入、共享和结束时间。
                </p>

                <div className="mt-8 grid gap-3 sm:grid-cols-3">
                  {[
                    { icon: Lock, title: "你掌控共享", desc: "浏览器会再次询问共享哪个屏幕" },
                    { icon: ShieldCheck, title: "明确授权", desc: "未勾选同意前不会建立画面通道" },
                    { icon: PhoneOff, title: "随时停止", desc: "停止共享或关闭页面即结束" },
                  ].map((item) => (
                    <div key={item.title} className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
                      <item.icon className="h-5 w-5 text-cyan-300" />
                      <p className="mt-3 text-sm font-black">{item.title}</p>
                      <p className="mt-1 text-xs leading-5 text-slate-400">{item.desc}</p>
                    </div>
                  ))}
                </div>

                {session.purpose && (
                  <div className="mt-7 rounded-2xl border border-cyan-300/20 bg-cyan-300/10 p-4 text-sm leading-6 text-cyan-50">
                    <b>本次协助事由：</b>
                    {session.purpose}
                  </div>
                )}
              </div>
            </section>

            <Card className="animate-pop p-6 sm:p-8">
              <div className="flex items-center gap-3">
                <div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-700">
                  <User className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-xl font-black tracking-tight text-slate-950">进入协助页面</h2>
                  <p className="text-sm text-slate-500">请使用真名，便于审计记录。</p>
                </div>
              </div>

              <div className="mt-6 space-y-4">
                <Field label="你的姓名" required>
                  <Input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="例如：王老师"
                    autoComplete="name"
                  />
                </Field>

                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <label className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-slate-700">
                    <input
                      type="checkbox"
                      checked={agreed}
                      onChange={(event) => setAgreed(event.target.checked)}
                      className="mt-1 h-5 w-5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                    />
                    <span>
                      我确认这是学校 IT 运维人员发起的协助，并同意其在本次会话期间查看我主动选择共享的屏幕内容。
                      我知道浏览器网页不能在未经本机 Agent / 远控软件授权的情况下控制系统。
                    </span>
                  </label>
                </div>

                {error && (
                  <Notice tone="red">
                    <ShieldAlert className="mt-0.5 h-4.5 w-4.5 shrink-0" />
                    {error}
                  </Notice>
                )}

                <Button
                  size="lg"
                  className="w-full"
                  onClick={acceptConsent}
                  disabled={!name.trim() || !agreed || joining}
                >
                  {joining ? "正在提交授权…" : "同意并进入协助"}
                  <ArrowRight className="h-5 w-5" />
                </Button>
                <p className="text-center text-xs leading-5 text-slate-400">
                  继续即表示你已阅读上述说明。协助记录仅用于学校内部运维安全审计。
                </p>
              </div>
            </Card>
          </div>
        ) : (
          <div className="grid flex-1 gap-6 py-7 xl:grid-cols-[minmax(0,1fr)_390px]">
            <div className="space-y-5">
              <Card className="animate-fade-up overflow-hidden">
                <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-4">
                  <div className="flex items-center gap-2 font-black text-slate-950">
                    <MonitorPlay className="h-5 w-5 text-brand-600" />
                    我的屏幕共享
                  </div>
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs font-bold ring-1 ring-inset",
                      sharing
                        ? "bg-emerald-50 text-emerald-700 ring-emerald-600/15"
                        : "bg-slate-100 text-slate-600 ring-slate-500/10",
                    )}
                  >
                    {sharing ? "共享中" : "未共享"}
                  </span>
                  <span className="hidden text-xs font-semibold text-slate-400 sm:inline">
                    连接：{iceState}
                  </span>
                  <Button
                    variant={sharing ? "secondary" : "primary"}
                    size="sm"
                    className="ml-auto"
                    onClick={sharing ? stopSharing : startScreenShare}
                    disabled={busyShare || unavailable}
                  >
                    <Video className="h-4 w-4" />
                    {busyShare ? "正在请求…" : sharing ? "停止共享" : "开始共享屏幕"}
                  </Button>
                </div>

                <div className="relative aspect-video overflow-hidden bg-navy-950">
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className={cn(
                      "h-full w-full object-contain",
                      localStream && showLocalPreview ? "block" : "hidden",
                    )}
                  />
                  {localStream && !showLocalPreview && (
                    <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(circle_at_50%_25%,rgba(16,185,129,0.18),transparent_45%),linear-gradient(135deg,#07111f,#10213a)] p-6 text-center text-white">
                      <div className="max-w-lg">
                        <div className="mx-auto grid h-20 w-20 place-items-center rounded-[1.75rem] border border-emerald-300/20 bg-emerald-300/10">
                          <MonitorPlay className="h-10 w-10 text-emerald-200" />
                        </div>
                        <h2 className="mt-6 text-2xl font-black">正在共享你的屏幕</h2>
                        <p className="mt-3 text-sm leading-7 text-slate-300">
                          画面已实时传送给管理员。此处已隐藏本地预览，避免“屏幕套屏幕”的无限镜像。
                          如需确认共享内容，可临时打开下方预览（看完请及时关闭）。
                        </p>
                        <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-amber-400/15 px-4 py-2 text-xs font-bold text-amber-200 ring-1 ring-inset ring-amber-300/20">
                          <ShieldAlert className="h-4 w-4" />
                          建议共享“窗口”或“浏览器标签页”，不要共享包含本页面的整个屏幕
                        </div>
                        <div className="mt-5">
                          <Button size="sm" variant="secondary" onClick={() => setShowLocalPreview(true)}>
                            <Video className="h-4 w-4" />
                            临时查看本地预览
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}
                  {localStream && showLocalPreview && (
                    <button
                      type="button"
                      onClick={() => setShowLocalPreview(false)}
                      className="absolute bottom-4 right-4 z-10 inline-flex items-center gap-2 rounded-full bg-black/60 px-4 py-2 text-xs font-bold text-white backdrop-blur hover:bg-black/75"
                    >
                      关闭预览（避免递归）
                    </button>
                  )}
                  {!localStream && (
                    <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(circle_at_50%_25%,rgba(16,185,129,0.18),transparent_45%),linear-gradient(135deg,#07111f,#10213a)] p-6 text-center text-white">
                      <div className="max-w-md">
                        <div className="mx-auto grid h-20 w-20 place-items-center rounded-[1.75rem] border border-white/15 bg-white/10">
                          <MonitorPlay className="h-10 w-10 text-emerald-200" />
                        </div>
                        <h2 className="mt-6 text-2xl font-black">准备共享你的屏幕</h2>
                        <p className="mt-3 text-sm leading-7 text-slate-300">
                          点击右上角“开始共享屏幕”，浏览器会弹出选择窗口。管理员只能看到你选择的内容。
                        </p>
                        <p className="mt-2 rounded-xl bg-amber-400/10 px-3 py-2 text-xs leading-6 text-amber-100 ring-1 ring-inset ring-amber-300/15">
                          推荐选择要演示的<b>窗口</b>或<b>浏览器标签页</b>；若选择“整个屏幕”，请不要把本页面一起共享，
                          否则会出现画面套画面的镜像效果。
                        </p>
                        {!supported && (
                          <div className="mt-4 rounded-2xl bg-rose-500/15 px-4 py-3">
                            <p className="text-xs font-bold text-rose-100">{shareHint}</p>
                            <p className="mt-2 text-[11px] leading-5 text-rose-100/80">
                              提示：局域网 IP 的 HTTP 地址不属于安全上下文；只有 HTTPS 或 localhost 才能调用屏幕共享。
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                  {sharing && (
                    <div className="pointer-events-none absolute left-4 top-4 inline-flex items-center gap-2 rounded-full bg-black/55 px-3 py-1.5 text-xs font-bold text-white backdrop-blur">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                      你正在共享屏幕，可随时停止
                    </div>
                  )}
                </div>

                {error && (
                  <div className="border-t border-rose-100 bg-rose-50 px-5 py-3">
                    <Notice tone="red" className="!border-0 !bg-transparent !px-0 !py-0">
                      <ShieldAlert className="mt-0.5 h-4.5 w-4.5 shrink-0" />
                      {error}
                    </Notice>
                  </div>
                )}
              </Card>

              {controlRequest && (
                <Card className="animate-pop border-brand-200 bg-brand-50 p-5">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                    <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-600 text-white">
                      <ShieldAlert className="h-5.5 w-5.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-black text-brand-950">管理员发来控制请求</h3>
                      <p className="mt-1 text-sm leading-6 text-brand-900/75">
                        {controlRequest.payload.message ?? "管理员请求发送控制事件。"}
                        请注意：当前网页不会直接控制你的操作系统；如对方要求安装软件或修改系统设置，
                        请确认对方身份，并使用学校授权的 Agent / 远控客户端。
                      </p>
                      <div className="mt-4 flex gap-2">
                        <Button size="sm" onClick={acknowledgeControl}>
                          <CheckCircle2 className="h-4 w-4" />
                          我已知晓
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => setControlRequest(null)}>
                          稍后处理
                        </Button>
                      </div>
                    </div>
                  </div>
                </Card>
              )}

              <Card className="p-5">
                <h3 className="flex items-center gap-2 font-black text-slate-950">
                  <ShieldCheck className="h-5 w-5 text-emerald-600" />
                  安全提示
                </h3>
                <ul className="mt-3 grid gap-2 text-sm leading-6 text-slate-600 sm:grid-cols-2">
                  <li className="rounded-2xl bg-slate-50 px-4 py-3">只共享排查问题所需的屏幕或窗口。</li>
                  <li className="rounded-2xl bg-slate-50 px-4 py-3">遇到索要密码、支付或隐私文件时请立即停止。</li>
                  <li className="rounded-2xl bg-slate-50 px-4 py-3">停止共享后，管理员将无法继续看到你的屏幕。</li>
                  <li className="rounded-2xl bg-slate-50 px-4 py-3">会话与授权时间已记录在学校审计日志中。</li>
                </ul>
                <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-slate-400">
                    授权时间：{session.consentAt ? formatFullDateTime(session.consentAt) : formatFullDateTime(session.createdAt)}
                  </p>
                  <Button variant="danger" onClick={endSession}>
                    <PhoneOff className="h-4.5 w-4.5" />
                    退出并结束协助
                  </Button>
                </div>
              </Card>
            </div>

            <div className="space-y-6">
              <Card className="p-5">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">当前会话</p>
                <h2 className="mt-2 text-lg font-black leading-7 text-slate-950">{session.title}</h2>
                <div className="mt-4 space-y-2.5 text-sm text-slate-600">
                  <p className="flex items-center gap-2"><User className="h-4 w-4 text-slate-400" />{(session.guestName ?? name) || "来访者"}</p>
                  <p className="flex items-center gap-2"><MonitorPlay className="h-4 w-4 text-slate-400" />{session.device?.name ?? "未绑定固定设备"}</p>
                  <p className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-600" />知情同意已记录</p>
                </div>
              </Card>

              <Card className="flex h-[520px] flex-col overflow-hidden">
                <SessionChat messages={messages} currentSender="guest" onSend={sendChat} disabled={unavailable} title="与管理员沟通" />
              </Card>
            </div>
          </div>
        )}

        <footer className="pt-4 text-center text-[11px] leading-5 text-slate-400">
          校园局域网远程协助原型 · 网页屏幕共享采用浏览器 WebRTC；系统级运维需授权 Agent · 请勿用于未授权监控
        </footer>
      </div>
    </main>
  );
}
