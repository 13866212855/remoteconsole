import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Cpu,
  DoorOpen,
  Info,
  Laptop,
  ListChecks,
  MonitorPlay,
  Network,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
  Users,
} from "lucide-react";
import Link from "next/link";
import { JobStatusBadge, SessionStatusBadge } from "@/components/badges";
import { CopyButton } from "@/components/ui";
import { ensureSeed } from "@/lib/seed";
import { auditActionLabels, jobTypeLabels } from "@/lib/labels";
import { cn, formatDateTime, timeAgo } from "@/lib/utils";
import { db } from "@/db";
import { desc } from "drizzle-orm";
import {
  auditEvents,
  classrooms,
  devices,
  remoteJobs,
  supportSessions,
} from "@/db/schema";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  await ensureSeed();

  const [deviceRows, classroomRows, sessionRows, jobRows, eventRows] =
    await Promise.all([
      db.query.devices.findMany({
        with: { classroom: true },
        orderBy: [desc(devices.createdAt)],
      }),
      db.query.classrooms.findMany({
        with: { devices: true },
        orderBy: [desc(classrooms.createdAt)],
      }),
      db.query.supportSessions.findMany({
        with: { device: { with: { classroom: true } } },
        orderBy: [desc(supportSessions.createdAt)],
        limit: 5,
      }),
      db.query.remoteJobs.findMany({
        with: { device: true },
        orderBy: [desc(remoteJobs.createdAt)],
        limit: 6,
      }),
      db.query.auditEvents.findMany({
        with: { session: true, device: true },
        orderBy: [desc(auditEvents.createdAt)],
        limit: 8,
      }),
    ]);

  const onlineCount = deviceRows.filter((device) => device.status === "online").length;
  const activeSessionCount = sessionRows.filter((session) =>
    ["waiting", "consented", "active"].includes(session.status),
  ).length;
  const queuedJobCount = jobRows.filter((job) =>
    ["queued", "dispatched", "running"].includes(job.status),
  ).length;
  const onlineRate = deviceRows.length
    ? Math.round((onlineCount / deviceRows.length) * 100)
    : 0;

  const stats = [
    {
      label: "纳管设备",
      value: deviceRows.length,
      sub: `${classroomRows.length} 个机房/阅览室`,
      icon: Laptop,
      accent: "from-brand-500 to-blue-400",
      ring: "text-brand-600 bg-brand-50",
    },
    {
      label: "当前在线",
      value: onlineCount,
      sub: `在线率 ${onlineRate}%`,
      icon: Network,
      accent: "from-emerald-500 to-teal-400",
      ring: "text-emerald-600 bg-emerald-50",
    },
    {
      label: "活动协助",
      value: activeSessionCount,
      sub: "等待授权 / 已接入",
      icon: MonitorPlay,
      accent: "from-violet-500 to-fuchsia-400",
      ring: "text-violet-600 bg-violet-50",
    },
    {
      label: "进行中任务",
      value: queuedJobCount,
      sub: "安装、重启与巡检",
      icon: ListChecks,
      accent: "from-amber-500 to-orange-400",
      ring: "text-amber-600 bg-amber-50",
    },
  ];

  const demoSession = sessionRows.find((session) => session.code === "246810");

  return (
    <div className="space-y-6">
      <section className="animate-fade-up overflow-hidden rounded-[2rem] border border-slate-200/70 bg-white shadow-[0_24px_70px_-44px_rgba(15,23,42,0.45)]">
        <div className="grid gap-0 lg:grid-cols-[minmax(0,1.25fr)_minmax(360px,0.75fr)]">
          <div className="relative p-6 sm:p-9 lg:p-10">
            <div className="bg-grid-light pointer-events-none absolute inset-0 opacity-70 [mask-image:linear-gradient(90deg,black,transparent_72%)]" />
            <div className="relative">
              <div className="inline-flex items-center gap-2 rounded-full border border-brand-100 bg-brand-50 px-3 py-1.5 text-xs font-bold text-brand-700">
                <Sparkles className="h-3.5 w-3.5" />
                可行性验证 · 授权式 Web 远程协助
              </div>
              <h1 className="text-balance mt-5 max-w-3xl text-3xl font-black leading-[1.12] tracking-[-0.04em] text-slate-950 sm:text-5xl">
                老师打开网页，
                <span className="bg-gradient-to-r from-brand-600 via-blue-500 to-cyan-500 bg-clip-text text-transparent">
                  你就能发起受控协助
                </span>
              </h1>
              <p className="mt-5 max-w-2xl text-sm leading-7 text-slate-600 sm:text-base">
                这个设计可以实现，但要分清两层：浏览器页面适合完成邀请、知情同意、WebRTC
                屏幕共享、对话和审计；若要静默安装软件、控制系统鼠标键盘、穿透还原卡或执行机房运维命令，
                仍需在教室电脑部署<b className="text-slate-900">签名 Agent</b>，或接入 RustDesk、MeshCentral、域管理等成熟系统。
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link
                  href="/sessions?new=1"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-brand-600 px-5 text-sm font-bold text-white shadow-[0_18px_38px_-18px_rgba(29,95,216,0.95)] transition hover:bg-brand-700 active:scale-[0.98]"
                >
                  创建协助码
                  <ArrowRight className="h-4.5 w-4.5" />
                </Link>
                {demoSession && (
                  <Link
                    href={`/join/${demoSession.code}`}
                    target="_blank"
                    className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 text-sm font-bold text-slate-800 shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
                  >
                    <MonitorPlay className="h-4.5 w-4.5 text-brand-600" />
                    打开来访者页面
                    <ArrowUpRight className="h-4 w-4 text-slate-400" />
                  </Link>
                )}
              </div>
              <div className="mt-7 grid gap-2.5 text-sm text-slate-600 sm:grid-cols-3">
                {[
                  { icon: CheckCircle2, text: "6 位邀请码与授权确认" },
                  { icon: MonitorPlay, text: "浏览器屏幕共享观看" },
                  { icon: ShieldCheck, text: "任务与审计可追溯" },
                ].map((item) => (
                  <div key={item.text} className="flex items-center gap-2">
                    <item.icon className="h-4.5 w-4.5 shrink-0 text-emerald-600" />
                    <span className="font-medium">{item.text}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="relative overflow-hidden bg-navy-950 p-6 text-white sm:p-8 lg:p-9">
            <div className="bg-grid-dark absolute inset-0 opacity-60" />
            <div className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-brand-500/25 blur-3xl" />
            <div className="absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-cyan-400/15 blur-3xl" />
            <div className="relative flex h-full flex-col">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold text-slate-200">推荐落地架构</p>
                <span className="rounded-full bg-emerald-400/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300 ring-1 ring-inset ring-emerald-300/20">
                  合规优先
                </span>
              </div>

              <div className="mt-7 space-y-3">
                {[
                  {
                    icon: Users,
                    title: "老师 / 来访者",
                    desc: "打开邀请链接，阅读并同意协助",
                  },
                  {
                    icon: MonitorPlay,
                    title: "WebRTC 协助通道",
                    desc: "屏幕共享、聊天、连接状态与信令",
                  },
                  {
                    icon: Cpu,
                    title: "教室机 Agent / 现有远控",
                    desc: "系统级键鼠、软件分发、电源与资产",
                  },
                  {
                    icon: ShieldCheck,
                    title: "审计与权限",
                    desc: "谁在何时对哪台设备做了什么",
                  },
                ].map((layer, index) => (
                  <div key={layer.title} className="relative">
                    {index < 3 && (
                      <span className="absolute left-[22px] top-12 h-[calc(100%-12px)] w-px bg-gradient-to-b from-cyan-300/40 to-transparent" />
                    )}
                    <div className="flex gap-3.5 rounded-2xl border border-white/10 bg-white/[0.06] p-3.5 backdrop-blur transition hover:bg-white/[0.09]">
                      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-500/90 to-cyan-400/80 shadow-lg">
                        <layer.icon className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-bold">{layer.title}</p>
                        <p className="mt-0.5 text-xs leading-5 text-slate-400">{layer.desc}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {demoSession && (
                <div className="mt-auto pt-6">
                  <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-cyan-200/80">
                          Demo Invite Code
                        </p>
                        <p className="mt-1 font-mono text-3xl font-black tracking-[0.22em] text-white">
                          {demoSession.code}
                        </p>
                      </div>
                      <CopyButton
                        value={`${typeof window === "undefined" ? "" : window.location.origin}/join/${demoSession.code}`}
                        label="复制邀请"
                        className="!bg-white !text-navy-950 hover:!bg-slate-100"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat, index) => (
          <div
            key={stat.label}
            className="animate-fade-up group rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_14px_40px_-30px_rgba(15,23,42,0.35)] transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_22px_54px_-30px_rgba(15,23,42,0.45)]"
            style={{ animationDelay: `${index * 70}ms` }}
          >
            <div className="flex items-start justify-between">
              <div className={cn("grid h-11 w-11 place-items-center rounded-2xl", stat.ring)}>
                <stat.icon className="h-5.5 w-5.5" />
              </div>
              <ArrowUpRight className="h-4.5 w-4.5 text-slate-300 transition group-hover:text-brand-500" />
            </div>
            <p className="mt-5 text-3xl font-black tracking-tight text-slate-950">{stat.value}</p>
            <p className="mt-1 text-sm font-bold text-slate-700">{stat.label}</p>
            <p className="mt-1 text-xs text-slate-500">{stat.sub}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(360px,0.85fr)]">
        <div className="space-y-6">
          <div className="rounded-[2rem] border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-xl font-black tracking-tight text-slate-950">
                  <DoorOpen className="h-5.5 w-5.5 text-brand-600" />
                  机房在线概览
                </h2>
                <p className="mt-1 text-sm text-slate-500">按校园网络和教室分组查看设备心跳。</p>
              </div>
              <Link
                href="/devices"
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
              >
                管理设备
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {classroomRows.map((classroom) => {
                const total = classroom.devices.length;
                const online = classroom.devices.filter((device) => device.status === "online").length;
                const rate = total ? Math.round((online / total) * 100) : 0;
                return (
                  <Link
                    key={classroom.id}
                    href={`/devices?classroom=${classroom.id}`}
                    className="group rounded-3xl border border-slate-200/80 bg-gradient-to-b from-white to-slate-50/70 p-5 transition duration-300 hover:-translate-y-1 hover:border-brand-200 hover:shadow-[0_22px_48px_-30px_rgba(29,95,216,0.55)]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="grid h-11 w-11 place-items-center rounded-2xl bg-navy-900 text-white">
                        <DoorOpen className="h-5 w-5" />
                      </div>
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-1 text-xs font-bold",
                          rate >= 60
                            ? "bg-emerald-50 text-emerald-700"
                            : rate > 0
                              ? "bg-amber-50 text-amber-800"
                              : "bg-slate-100 text-slate-600",
                        )}
                      >
                        {online}/{total} 在线
                      </span>
                    </div>
                    <h3 className="mt-4 line-clamp-2 text-base font-black leading-6 text-slate-950">
                      {classroom.name}
                    </h3>
                    <p className="mt-1 font-mono text-xs text-slate-500">{classroom.subnet}</p>
                    <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          rate >= 60
                            ? "bg-gradient-to-r from-emerald-500 to-teal-400"
                            : rate > 0
                              ? "bg-gradient-to-r from-amber-500 to-orange-400"
                              : "bg-slate-300",
                        )}
                        style={{ width: `${rate}%` }}
                      />
                    </div>
                    <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
                      <span>管理员：{classroom.adminName ?? "未分配"}</span>
                      <ArrowUpRight className="h-4 w-4 text-slate-300 transition group-hover:text-brand-600" />
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>

          <div className="overflow-hidden rounded-[2rem] border border-slate-200/80 bg-white shadow-sm">
            <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-5 py-5 sm:px-7">
              <div>
                <h2 className="flex items-center gap-2 text-xl font-black tracking-tight text-slate-950">
                  <TerminalSquare className="h-5.5 w-5.5 text-brand-600" />
                  最近远程任务
                </h2>
                <p className="mt-1 text-sm text-slate-500">任务队列、Agent 回执和执行结果。</p>
              </div>
              <Link
                href="/devices"
                className="hidden h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-brand-700 transition hover:bg-brand-50 sm:inline-flex"
              >
                查看全部
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-xs uppercase tracking-[0.08em] text-slate-500">
                    <th className="px-7 py-3.5 font-bold">任务</th>
                    <th className="px-4 py-3.5 font-bold">设备</th>
                    <th className="px-4 py-3.5 font-bold">类型</th>
                    <th className="px-4 py-3.5 font-bold">状态</th>
                    <th className="px-7 py-3.5 text-right font-bold">时间</th>
                  </tr>
                </thead>
                <tbody>
                  {jobRows.map((job) => (
                    <tr key={job.id} className="border-b border-slate-50 transition last:border-0 hover:bg-slate-50/70">
                      <td className="px-7 py-4">
                        <p className="font-bold text-slate-900">{job.title}</p>
                        {job.result && <p className="mt-1 line-clamp-1 text-xs text-slate-500">{job.result}</p>}
                      </td>
                      <td className="px-4 py-4 font-medium text-slate-700">{job.device.name}</td>
                      <td className="px-4 py-4 text-slate-600">{jobTypeLabels[job.type] ?? job.type}</td>
                      <td className="px-4 py-4"><JobStatusBadge status={job.status} /></td>
                      <td className="px-7 py-4 text-right text-xs text-slate-500">{timeAgo(job.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="overflow-hidden rounded-[2rem] border border-slate-200/80 bg-white shadow-sm">
            <div className="border-b border-slate-100 p-6">
              <h2 className="flex items-center gap-2 text-lg font-black tracking-tight text-slate-950">
                <Clock3 className="h-5 w-5 text-brand-600" />
                实时审计动态
              </h2>
              <p className="mt-1 text-sm text-slate-500">授权、任务、会话动作均留痕。</p>
            </div>
            <div className="relative px-6 pb-6">
              <div className="absolute bottom-8 left-[38px] top-7 w-px bg-slate-200" />
              <div className="space-y-5">
                {eventRows.map((event) => (
                  <div key={event.id} className="relative flex gap-3.5">
                    <div
                      className={cn(
                        "relative z-10 mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full ring-4 ring-white",
                        event.action.includes("completed") || event.action === "consent_granted"
                          ? "bg-emerald-100 text-emerald-700"
                          : event.action.includes("created") || event.action.includes("dispatched")
                            ? "bg-brand-100 text-brand-700"
                            : "bg-slate-100 text-slate-600",
                      )}
                    >
                      {event.action.includes("completed") ? (
                        <CheckCircle2 className="h-4 w-4" />
                      ) : event.action.includes("created") ? (
                        <ListChecks className="h-4 w-4" />
                      ) : (
                        <ShieldCheck className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <p className="text-sm font-bold leading-5 text-slate-900">
                        {auditActionLabels[event.action] ?? event.action}
                        <span className="ml-2 text-xs font-medium text-slate-400">{event.actor}</span>
                      </p>
                      <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-600">{event.message}</p>
                      <p className="mt-1.5 text-[11px] font-medium text-slate-400">
                        {event.device?.name ?? event.session?.code ?? "系统"} · {formatDateTime(event.createdAt)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-[2rem] border border-amber-200/80 bg-gradient-to-br from-amber-50 to-orange-50 p-6 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-amber-100 text-amber-700">
                <ShieldAlert className="h-5.5 w-5.5" />
              </div>
              <div>
                <h2 className="text-lg font-black tracking-tight text-amber-950">重要边界</h2>
                <p className="mt-2 text-sm leading-6 text-amber-900/80">
                  纯网页不能绕过浏览器沙箱去控制操作系统、静默安装软件或绕过教室还原系统。
                  本项目中的“任务”是完整编排与审计原型；真实下发必须连接你校内已认证的 Agent、
                  域策略或成熟远控平台。
                </p>
                <Link
                  href="/deploy"
                  className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-xl bg-amber-600 px-4 text-sm font-bold text-white transition hover:bg-amber-700"
                >
                  查看落地部署方案
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>

          <div className="rounded-[2rem] border border-slate-200/80 bg-navy-950 p-6 text-white shadow-sm">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Info className="h-4.5 w-4.5 text-cyan-300" />
              最近协助会话
            </div>
            <div className="mt-4 space-y-3">
              {sessionRows.map((session) => (
                <Link
                  key={session.id}
                  href={`/sessions/${session.code}`}
                  className="block rounded-2xl border border-white/10 bg-white/[0.05] p-4 transition hover:border-cyan-300/30 hover:bg-white/[0.09]"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-mono text-lg font-black tracking-[0.18em] text-cyan-200">
                      {session.code}
                    </p>
                    <SessionStatusBadge status={session.status} />
                  </div>
                  <p className="mt-2 truncate text-sm font-bold">{session.title}</p>
                  <p className="mt-1 truncate text-xs text-slate-400">
                    {session.guestName ?? "未填写来访者"} · {session.device?.name ?? "未绑定设备"}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
