"use client";

import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  LifeBuoy,
  Link2,
  MonitorPlay,
  Plus,
  Search,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { SessionStatusBadge } from "@/components/badges";
import {
  Button,
  Card,
  CopyButton,
  Field,
  Input,
  Modal,
  Notice,
  Select,
  Textarea,
} from "@/components/ui";
import { cn, formatDateTime, timeAgo } from "@/lib/utils";

export type SessionDeviceOption = {
  id: string;
  name: string;
  classroomName: string | null;
};

export type SessionListItem = {
  id: string;
  code: string;
  title: string;
  guestName: string | null;
  deviceId: string | null;
  status: string;
  purpose: string | null;
  consent: boolean;
  screenShared: boolean;
  createdAt: string;
  expiresAt: string | null;
  device?: {
    id: string;
    name: string;
    ipAddress: string | null;
    classroom?: { name: string } | null;
  } | null;
};

type NoticeState = { tone: "green" | "red" | "blue"; text: string } | null;

export default function SessionsClient({
  initialSessions,
  devices,
}: {
  initialSessions: SessionListItem[];
  devices: SessionDeviceOption[];
}) {
  const router = useRouter();
  const [sessions] = useState(initialSessions);
  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [notice, setNotice] = useState<NoticeState>(null);
  const [form, setForm] = useState({
    title: "",
    guestName: "",
    deviceId: "",
    purpose: "",
    ttlMinutes: "120",
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") {
      const deviceId = params.get("deviceId");
      setForm((current) => ({ ...current, deviceId: deviceId ?? "" }));
      setCreateOpen(true);
    }
  }, []);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return sessions.filter((session) => {
      if (statusFilter !== "all" && session.status !== statusFilter) return false;
      if (!keyword) return true;
      return [
        session.code,
        session.title,
        session.guestName,
        session.purpose,
        session.device?.name,
        session.device?.ipAddress,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(keyword);
    });
  }, [sessions, query, statusFilter]);

  async function createSession() {
    setSubmitting(true);
    setNotice(null);
    try {
      const response = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          deviceId: form.deviceId || null,
          ttlMinutes: Number(form.ttlMinutes),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "创建会话失败");
      router.push(`/sessions/${data.session.code}`);
    } catch (error) {
      setNotice({
        tone: "red",
        text: error instanceof Error ? error.message : "创建会话失败",
      });
      setSubmitting(false);
    }
  }

  const waitingCount = sessions.filter((s) => s.status === "waiting").length;
  const activeCount = sessions.filter((s) => ["consented", "active"].includes(s.status)).length;
  const endedCount = sessions.filter((s) => ["ended", "declined", "expired"].includes(s.status)).length;

  return (
    <div className="space-y-6">
      <div className="animate-fade-up flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-violet-100 bg-violet-50 px-3 py-1.5 text-xs font-bold text-violet-700">
            <LifeBuoy className="h-3.5 w-3.5" />
            协助会话 / Consent-first Support
          </div>
          <h1 className="mt-4 text-3xl font-black tracking-[-0.035em] text-slate-950 sm:text-4xl">
            一个链接，发起受控远程协助
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
            生成 6 位协助码和来访者链接。对方打开后必须填写身份并明确授权，才能进入屏幕共享；
            所有状态、对话和结束动作都会记录。
          </p>
        </div>
        <Button size="lg" onClick={() => setCreateOpen(true)}>
          <Plus className="h-5 w-5" />
          新建协助会话
        </Button>
      </div>

      {notice && (
        <Notice tone={notice.tone}>
          <XCircle className="mt-0.5 h-4.5 w-4.5 shrink-0" />
          {notice.text}
        </Notice>
      )}

      <section className="grid gap-4 md:grid-cols-3">
        {[
          { label: "等待来访者", value: waitingCount, icon: Clock3, tone: "bg-amber-50 text-amber-700" },
          { label: "授权 / 协助中", value: activeCount, icon: MonitorPlay, tone: "bg-emerald-50 text-emerald-700" },
          { label: "已结束历史", value: endedCount, icon: CheckCircle2, tone: "bg-slate-100 text-slate-700" },
        ].map((item) => (
          <Card key={item.label} className="flex items-center gap-4 p-5">
            <div className={cn("grid h-12 w-12 place-items-center rounded-2xl", item.tone)}>
              <item.icon className="h-6 w-6" />
            </div>
            <div>
              <p className="text-2xl font-black tracking-tight text-slate-950">{item.value}</p>
              <p className="text-sm font-bold text-slate-500">{item.label}</p>
            </div>
          </Card>
        ))}
      </section>

      <Card className="p-4 sm:p-5">
        <div className="grid gap-3 lg:grid-cols-[minmax(260px,1fr)_200px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索协助码、老师姓名、设备或用途"
              className="pl-10"
            />
          </div>
          <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="all">全部状态</option>
            <option value="waiting">等待授权</option>
            <option value="consented">已同意</option>
            <option value="active">协助中</option>
            <option value="ended">已结束</option>
            <option value="declined">已拒绝</option>
            <option value="expired">已过期</option>
          </Select>
        </div>
      </Card>

      <div className="grid gap-4">
        {filtered.map((session, index) => {
          const inviteUrl =
            typeof window === "undefined"
              ? `/join/${session.code}`
              : `${window.location.origin}/join/${session.code}`;
          const isLive = ["waiting", "consented", "active"].includes(session.status);
          return (
            <Card
              key={session.id}
              className="animate-fade-up overflow-hidden p-0 transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_24px_60px_-36px_rgba(15,23,42,0.5)]"
              style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
            >
              <div className="grid gap-0 lg:grid-cols-[210px_minmax(0,1fr)_auto]">
                <div className={cn(
                  "relative flex flex-col justify-between gap-4 p-6",
                  isLive ? "bg-navy-950 text-white" : "bg-slate-100 text-slate-800",
                )}>
                  {isLive && <div className="bg-grid-dark absolute inset-0 opacity-50" />}
                  <div className="relative">
                    <p className={cn("text-[11px] font-bold uppercase tracking-[0.18em]", isLive ? "text-cyan-200/80" : "text-slate-500")}>
                      Support Code
                    </p>
                    <p className={cn("mt-1 font-mono text-4xl font-black tracking-[0.18em]", isLive ? "text-white" : "text-slate-950")}>
                      {session.code}
                    </p>
                  </div>
                  <div className="relative">
                    <SessionStatusBadge status={session.status} />
                  </div>
                </div>

                <div className="min-w-0 p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-lg font-black tracking-tight text-slate-950">{session.title}</h2>
                      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
                        <span className="inline-flex items-center gap-1.5">
                          <Users className="h-4 w-4 text-slate-400" />
                          {session.guestName ?? "未填写来访者"}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <MonitorPlay className="h-4 w-4 text-slate-400" />
                          {session.device?.name ?? "未绑定设备"}
                          {session.device?.ipAddress ? ` · ${session.device.ipAddress}` : ""}
                        </span>
                      </p>
                    </div>
                    <p className="text-xs text-slate-400">{timeAgo(session.createdAt)}创建</p>
                  </div>

                  {session.purpose && (
                    <p className="mt-3 line-clamp-2 rounded-2xl bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-600">
                      {session.purpose}
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                    <span className={cn(
                      "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-bold ring-1 ring-inset",
                      session.consent ? "bg-emerald-50 text-emerald-700 ring-emerald-600/15" : "bg-amber-50 text-amber-800 ring-amber-600/20",
                    )}>
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {session.consent ? "已获得授权" : "尚未授权"}
                    </span>
                    <span className={cn(
                      "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-bold ring-1 ring-inset",
                      session.screenShared ? "bg-blue-50 text-blue-700 ring-blue-600/15" : "bg-slate-100 text-slate-600 ring-slate-500/10",
                    )}>
                      <MonitorPlay className="h-3.5 w-3.5" />
                      {session.screenShared ? "屏幕共享已开启" : "未共享屏幕"}
                    </span>
                    {session.expiresAt && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-50 px-2.5 py-1 font-bold text-slate-500 ring-1 ring-inset ring-slate-500/10">
                        <Clock3 className="h-3.5 w-3.5" />
                        有效期至 {formatDateTime(session.expiresAt, { hour: "2-digit", minute: "2-digit", month: "2-digit", day: "2-digit" })}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-row flex-wrap items-center gap-2 border-t border-slate-100 bg-slate-50/50 px-6 py-5 lg:w-56 lg:flex-col lg:items-stretch lg:justify-center lg:border-l lg:border-t-0">
                  <Link
                    href={`/sessions/${session.code}`}
                    className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-brand-600 px-4 text-sm font-bold text-white transition hover:bg-brand-700 lg:flex-none"
                  >
                    进入控制台
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <CopyButton value={inviteUrl} label="复制来访者链接" className="flex-1 lg:flex-none" />
                  <Link
                    href={`/join/${session.code}`}
                    target="_blank"
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold text-slate-500 transition hover:bg-white hover:text-brand-700"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    打开邀请页
                  </Link>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <Card className="p-14 text-center">
          <LifeBuoy className="mx-auto h-12 w-12 text-slate-300" />
          <h2 className="mt-4 text-xl font-black text-slate-950">还没有匹配的协助会话</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
            创建会话后，把链接发给教室电脑前的老师。对方不需要登录，只需打开页面并完成授权。
          </p>
          <Button size="lg" className="mt-6" onClick={() => setCreateOpen(true)}>
            <Plus className="h-5 w-5" />立即创建
          </Button>
        </Card>
      )}

      <Modal
        open={createOpen}
        onClose={() => (submitting ? undefined : setCreateOpen(false))}
        title="新建远程协助会话"
        subtitle="生成一次性 6 位协助码；来访者授权后才能共享屏幕。"
      >
        <div className="space-y-4">
          <Field label="会话标题" required>
            <Input
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              placeholder="例如：致远楼 301 软件安装支持"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="来访者姓名">
              <Input
                value={form.guestName}
                onChange={(event) => setForm({ ...form, guestName: event.target.value })}
                placeholder="王老师"
              />
            </Field>
            <Field label="绑定设备（可选）">
              <Select value={form.deviceId} onChange={(event) => setForm({ ...form, deviceId: event.target.value })}>
                <option value="">不绑定具体设备</option>
                {devices.map((device) => (
                  <option key={device.id} value={device.id}>
                    {device.name}{device.classroomName ? ` · ${device.classroomName}` : ""}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="协助事由">
            <Textarea
              value={form.purpose}
              onChange={(event) => setForm({ ...form, purpose: event.target.value })}
              placeholder="简要说明本次协助目的，例如安装教学软件、配置打印机或排查投屏问题。"
            />
          </Field>
          <Field label="链接有效期">
            <Select value={form.ttlMinutes} onChange={(event) => setForm({ ...form, ttlMinutes: event.target.value })}>
              <option value="30">30 分钟</option>
              <option value="120">2 小时</option>
              <option value="480">8 小时（一个工作日）</option>
              <option value="1440">24 小时</option>
            </Select>
          </Field>
          <Notice tone="blue">
            <ShieldCheck className="mt-0.5 h-4.5 w-4.5 shrink-0" />
            <span>
              邀请页会明确提示屏幕共享和审计范围。请仅对学校自有设备或已获得授权的人员使用，不要用于隐蔽监控。
            </span>
          </Notice>
        </div>
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={submitting}>取消</Button>
          <Button onClick={createSession} disabled={submitting}>
            {submitting ? "正在生成协助码…" : "生成协助码并进入控制台"}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
