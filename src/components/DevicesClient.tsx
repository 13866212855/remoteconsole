"use client";

import {
  Camera,
  CheckCircle2,
  ChevronRight,
  Download,
  HeartPulse,
  Info,
  Laptop,
  LifeBuoy,
  MonitorSmartphone,
  Plus,
  RotateCw,
  Search,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { DeviceStatusBadge, JobStatusBadge } from "@/components/badges";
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
import { jobTypeLabels } from "@/lib/labels";
import { cn, formatFullDateTime, timeAgo } from "@/lib/utils";

export type ClassroomDTO = {
  id: string;
  name: string;
  campus: string;
  roomNumber: string | null;
  subnet: string | null;
  adminName: string | null;
};

export type DeviceDTO = {
  id: string;
  classroomId: string | null;
  name: string;
  hostname: string | null;
  os: string;
  ipAddress: string | null;
  macAddress: string | null;
  status: "online" | "offline" | "maintenance";
  agentVersion: string | null;
  enrollmentCode: string;
  lastSeenAt: string | null;
  notes: string | null;
  classroom?: ClassroomDTO | null;
};

type JobDTO = {
  id: string;
  deviceId: string;
  type: string;
  title: string;
  payload: Record<string, unknown>;
  status: string;
  result: string | null;
  createdAt: string;
  dispatchedAt: string | null;
  completedAt: string | null;
};

type NoticeState = { tone: "green" | "red" | "blue"; text: string } | null;

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((data as { error?: string }).error ?? "请求失败，请稍后重试");
  }
  return data as T;
}

export default function DevicesClient({
  initialDevices,
  classrooms,
  initialQuery = "",
  initialClassroom = "all",
  initialStatus = "all",
}: {
  initialDevices: DeviceDTO[];
  classrooms: ClassroomDTO[];
  initialQuery?: string;
  initialClassroom?: string;
  initialStatus?: string;
}) {
  const router = useRouter();
  const [devices, setDevices] = useState<DeviceDTO[]>(initialDevices);
  const [query, setQuery] = useState(initialQuery);
  const [classroomFilter, setClassroomFilter] = useState(
    initialClassroom || "all",
  );
  const [statusFilter, setStatusFilter] = useState(initialStatus || "all");

  const [addOpen, setAddOpen] = useState(false);
  const [installDevice, setInstallDevice] = useState<DeviceDTO | null>(null);
  const [detailDeviceId, setDetailDeviceId] = useState<string | null>(null);
  const [detailJobs, setDetailJobs] = useState<JobDTO[]>([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);

  const [form, setForm] = useState({
    name: "",
    classroomId: initialClassroom !== "all" ? initialClassroom : "",
    hostname: "",
    os: "Windows 11 教育版 23H2",
    ipAddress: "",
    macAddress: "",
    notes: "",
  });
  const [installForm, setInstallForm] = useState({
    packageName: "",
    packageId: "",
    silent: true,
  });

  useEffect(() => setDevices(initialDevices), [initialDevices]);

  const detailDevice = useMemo(
    () => devices.find((device) => device.id === detailDeviceId) ?? null,
    [devices, detailDeviceId],
  );

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return devices.filter((device) => {
      if (classroomFilter !== "all" && device.classroomId !== classroomFilter) return false;
      if (statusFilter !== "all" && device.status !== statusFilter) return false;
      if (!keyword) return true;
      const haystack = [
        device.name,
        device.hostname,
        device.ipAddress,
        device.macAddress,
        device.enrollmentCode,
        device.os,
        device.classroom?.name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(keyword);
    });
  }, [devices, query, classroomFilter, statusFilter]);

  function flash(next: NoticeState) {
    setNotice(next);
    window.setTimeout(() => setNotice(null), 4200);
  }

  function openAdd() {
    setForm((current) => ({
      ...current,
      classroomId: classroomFilter !== "all" ? classroomFilter : "",
    }));
    setAddOpen(true);
  }

  async function createDevice() {
    if (!form.name.trim()) {
      flash({ tone: "red", text: "请填写设备名称，例如 ZY301-PC-04。" });
      return;
    }
    setSubmitting(true);
    try {
      const data = await requestJson<{ device: DeviceDTO }>("/api/devices", {
        method: "POST",
        body: JSON.stringify(form),
      });
      setDevices((current) => [data.device, ...current]);
      setAddOpen(false);
      setForm({
        name: "",
        classroomId: "",
        hostname: "",
        os: "Windows 11 教育版 23H2",
        ipAddress: "",
        macAddress: "",
        notes: "",
      });
      router.refresh();
      flash({ tone: "green", text: `设备已建档，接入码为 ${data.device.enrollmentCode}。` });
    } catch (error) {
      flash({ tone: "red", text: error instanceof Error ? error.message : "创建设备失败" });
    } finally {
      setSubmitting(false);
    }
  }

  async function createJob(
    device: DeviceDTO,
    type: string,
    options?: { title?: string; payload?: Record<string, unknown>; confirm?: string },
  ) {
    if (options?.confirm && !window.confirm(options.confirm)) return;
    const key = `${device.id}-${type}`;
    setBusyKey(key);
    try {
      const data = await requestJson<{ job: JobDTO }>(
        `/api/devices/${device.id}/jobs`,
        {
          method: "POST",
          body: JSON.stringify({
            type,
            title: options?.title,
            payload: options?.payload ?? {},
          }),
        },
      );
      if (detailDeviceId === device.id) {
        setDetailJobs((current) => [data.job, ...current]);
      }
      router.refresh();
      flash({ tone: "green", text: `任务“${data.job.title}”已进入队列。` });
    } catch (error) {
      flash({ tone: "red", text: error instanceof Error ? error.message : "创建任务失败" });
    } finally {
      setBusyKey(null);
    }
  }

  async function sendMessage(device: DeviceDTO) {
    const message = window.prompt("发送到教室机的提示内容：", "正在发起远程协助，请保持电源开启并同意屏幕共享。");
    if (!message?.trim()) return;
    await createJob(device, "message", {
      title: "发送屏幕提示",
      payload: { message: message.trim() },
    });
  }

  async function heartbeat(device: DeviceDTO) {
    setBusyKey(`${device.id}-heartbeat`);
    try {
      await requestJson("/api/agent/heartbeat", {
        method: "POST",
        body: JSON.stringify({
          enrollmentCode: device.enrollmentCode,
          agentVersion: device.agentVersion ?? "LAN Support Agent Demo 1.0",
        }),
      });
      setDevices((current) =>
        current.map((item) =>
          item.id === device.id
            ? { ...item, status: "online", lastSeenAt: new Date().toISOString() }
            : item,
        ),
      );
      router.refresh();
      flash({ tone: "green", text: `已收到 ${device.name} 的模拟 Agent 心跳。` });
    } catch (error) {
      flash({ tone: "red", text: error instanceof Error ? error.message : "心跳失败" });
    } finally {
      setBusyKey(null);
    }
  }

  async function openDetail(device: DeviceDTO) {
    setDetailDeviceId(device.id);
    setJobsLoading(true);
    try {
      const data = await requestJson<{ jobs: JobDTO[] }>(`/api/devices/${device.id}/jobs`);
      setDetailJobs(data.jobs);
    } catch {
      setDetailJobs([]);
    } finally {
      setJobsLoading(false);
    }
  }

  async function updateJob(job: JobDTO, status: string, result?: string) {
    setBusyKey(job.id);
    try {
      const data = await requestJson<{ job: JobDTO }>(`/api/jobs/${job.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status, result }),
      });
      setDetailJobs((current) =>
        current.map((item) => (item.id === job.id ? data.job : item)),
      );
      router.refresh();
      flash({ tone: "green", text: `任务已更新为“${jobTypeLabels[job.type] ?? job.type} / ${status}”。` });
    } catch (error) {
      flash({ tone: "red", text: error instanceof Error ? error.message : "更新任务失败" });
    } finally {
      setBusyKey(null);
    }
  }

  async function removeDevice(device: DeviceDTO) {
    if (!window.confirm(`确定删除设备“${device.name}”吗？历史协助记录会保留，但未完成任务将被删除。`)) return;
    setBusyKey(`${device.id}-delete`);
    try {
      await requestJson(`/api/devices/${device.id}`, { method: "DELETE" });
      setDevices((current) => current.filter((item) => item.id !== device.id));
      setDetailDeviceId(null);
      router.refresh();
      flash({ tone: "green", text: "设备已从台账移除。" });
    } catch (error) {
      flash({ tone: "red", text: error instanceof Error ? error.message : "删除失败" });
    } finally {
      setBusyKey(null);
    }
  }

  const resetFilters = () => {
    setQuery("");
    setClassroomFilter("all");
    setStatusFilter("all");
    router.replace("/devices");
  };

  return (
    <div className="space-y-6">
      <div className="animate-fade-up flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-brand-100 bg-brand-50 px-3 py-1.5 text-xs font-bold text-brand-700">
            <MonitorSmartphone className="h-3.5 w-3.5" />
            设备机房 / Device Inventory
          </div>
          <h1 className="mt-4 text-3xl font-black tracking-[-0.035em] text-slate-950 sm:text-4xl">
            教室设备与远程任务
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
            维护机房设备台账和接入码；创建软件安装、重启、快照和消息任务。当前任务执行通过“Agent 模拟器”回执演示，
            接入真实签名 Agent 后可由终端拉取并执行。
          </p>
        </div>
        <Button onClick={openAdd} size="lg" className="shrink-0">
          <Plus className="h-5 w-5" />
          添加设备
        </Button>
      </div>

      {notice && (
        <Notice tone={notice.tone} className="animate-pop">
          {notice.tone === "green" ? (
            <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0" />
          ) : notice.tone === "red" ? (
            <XCircle className="mt-0.5 h-4.5 w-4.5 shrink-0" />
          ) : (
            <Info className="mt-0.5 h-4.5 w-4.5 shrink-0" />
          )}
          <span>{notice.text}</span>
        </Notice>
      )}

      <Card className="p-4 sm:p-5">
        <div className="grid gap-3 lg:grid-cols-[minmax(260px,1fr)_220px_180px_auto]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索设备名、IP、MAC、接入码或机房"
              className="pl-10"
              aria-label="搜索设备"
            />
          </div>
          <Select
            value={classroomFilter}
            onChange={(event) => setClassroomFilter(event.target.value)}
            aria-label="按机房筛选"
          >
            <option value="all">全部机房</option>
            {classrooms.map((classroom) => (
              <option key={classroom.id} value={classroom.id}>
                {classroom.name}
              </option>
            ))}
          </Select>
          <Select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="按状态筛选"
          >
            <option value="all">全部状态</option>
            <option value="online">在线</option>
            <option value="offline">离线</option>
            <option value="maintenance">维护中</option>
          </Select>
          <Button variant="secondary" onClick={resetFilters}>
            重置筛选
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span className="rounded-full bg-slate-100 px-2.5 py-1 font-bold text-slate-700">
            {filtered.length} / {devices.length} 台设备
          </span>
          <span>在线 {devices.filter((d) => d.status === "online").length}</span>
          <span className="text-slate-300">•</span>
          <span>维护 {devices.filter((d) => d.status === "maintenance").length}</span>
          <span className="text-slate-300">•</span>
          <span>离线 {devices.filter((d) => d.status === "offline").length}</span>
        </div>
      </Card>

      <Card className="hidden overflow-hidden lg:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1120px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/80 text-xs uppercase tracking-[0.08em] text-slate-500">
                <th className="px-6 py-4 font-bold">设备 / 接入码</th>
                <th className="px-4 py-4 font-bold">机房与地址</th>
                <th className="px-4 py-4 font-bold">系统 / Agent</th>
                <th className="px-4 py-4 font-bold">最近心跳</th>
                <th className="px-4 py-4 font-bold">状态</th>
                <th className="px-6 py-4 text-right font-bold">远程操作</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((device) => (
                <tr key={device.id} className="border-b border-slate-50 transition last:border-0 hover:bg-brand-50/35">
                  <td className="px-6 py-4">
                    <button type="button" onClick={() => openDetail(device)} className="flex items-center gap-3 text-left">
                      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-navy-900 text-white shadow-sm">
                        <Laptop className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-black text-slate-950 hover:text-brand-700">{device.name}</p>
                        <p className="mt-0.5 truncate font-mono text-xs text-slate-500">
                          {device.hostname ?? "未命名主机"} · {device.enrollmentCode}
                        </p>
                      </div>
                    </button>
                  </td>
                  <td className="px-4 py-4">
                    <p className="max-w-[220px] truncate font-bold text-slate-700">
                      {device.classroom?.name ?? "未分配机房"}
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-slate-500">
                      {device.ipAddress ?? "未分配 IP"}
                    </p>
                  </td>
                  <td className="px-4 py-4">
                    <p className="max-w-[210px] truncate text-xs font-semibold text-slate-700">{device.os}</p>
                    <p className="mt-0.5 max-w-[210px] truncate text-xs text-slate-500">
                      {device.agentVersion ?? "未安装 Agent"}
                    </p>
                  </td>
                  <td className="px-4 py-4 text-xs font-medium text-slate-500">
                    {timeAgo(device.lastSeenAt)}
                  </td>
                  <td className="px-4 py-4"><DeviceStatusBadge status={device.status} /></td>
                  <td className="px-6 py-4">
                    <div className="flex items-center justify-end gap-1.5">
                      <Link
                        href={`/sessions?new=1&deviceId=${encodeURIComponent(device.id)}`}
                        title="发起协助"
                        className="grid h-9 w-9 place-items-center rounded-xl text-brand-700 transition hover:bg-brand-100"
                      >
                        <LifeBuoy className="h-4.5 w-4.5" />
                      </Link>
                      <button
                        type="button"
                        title="安装应用"
                        onClick={() => setInstallDevice(device)}
                        className="grid h-9 w-9 place-items-center rounded-xl text-slate-600 transition hover:bg-slate-100 hover:text-slate-950"
                      >
                        <Download className="h-4.5 w-4.5" />
                      </button>
                      <button
                        type="button"
                        title="屏幕快照任务"
                        disabled={busyKey === `${device.id}-screenshot`}
                        onClick={() =>
                          createJob(device, "screenshot", {
                            title: "采集屏幕快照",
                            payload: { reason: "管理员手动巡检" },
                          })
                        }
                        className="grid h-9 w-9 place-items-center rounded-xl text-slate-600 transition hover:bg-slate-100 hover:text-slate-950 disabled:opacity-50"
                      >
                        <Camera className="h-4.5 w-4.5" />
                      </button>
                      <button
                        type="button"
                        title="发送提示"
                        onClick={() => sendMessage(device)}
                        className="grid h-9 w-9 place-items-center rounded-xl text-slate-600 transition hover:bg-slate-100 hover:text-slate-950"
                      >
                        <Send className="h-4.5 w-4.5" />
                      </button>
                      <button
                        type="button"
                        title="创建重启任务"
                        disabled={busyKey === `${device.id}-restart`}
                        onClick={() =>
                          createJob(device, "restart", {
                            title: `重启 ${device.name}`,
                            payload: { delaySeconds: 30 },
                            confirm: `将为“${device.name}”创建重启任务。演示环境不会真实重启设备，是否继续？`,
                          })
                        }
                        className="grid h-9 w-9 place-items-center rounded-xl text-amber-700 transition hover:bg-amber-100 disabled:opacity-50"
                      >
                        <RotateCw className={cn("h-4.5 w-4.5", busyKey === `${device.id}-restart` && "animate-spin")} />
                      </button>
                      <button
                        type="button"
                        title="设备详情"
                        onClick={() => openDetail(device)}
                        className="grid h-9 w-9 place-items-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-950"
                      >
                        <ChevronRight className="h-5 w-5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <div className="px-6 py-16 text-center">
              <MonitorSmartphone className="mx-auto h-10 w-10 text-slate-300" />
              <p className="mt-3 font-bold text-slate-800">没有匹配的设备</p>
              <p className="mt-1 text-sm text-slate-500">尝试调整关键词或筛选条件，或添加一台新设备。</p>
              <Button onClick={openAdd} className="mt-5"><Plus className="h-4 w-4" />添加设备</Button>
            </div>
          )}
        </div>
      </Card>

      <div className="grid gap-4 lg:hidden">
        {filtered.map((device) => (
          <Card key={device.id} className="p-5">
            <div className="flex items-start justify-between gap-3">
              <button type="button" onClick={() => openDetail(device)} className="flex min-w-0 items-center gap-3 text-left">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-navy-900 text-white">
                  <Laptop className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate font-black text-slate-950">{device.name}</p>
                  <p className="mt-0.5 truncate font-mono text-xs text-slate-500">{device.ipAddress ?? "未分配 IP"}</p>
                </div>
              </button>
              <DeviceStatusBadge status={device.status} />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 text-xs text-slate-600">
              <div className="rounded-xl bg-slate-50 p-2.5">
                <p className="text-slate-400">机房</p>
                <p className="mt-0.5 line-clamp-2 font-bold">{device.classroom?.name ?? "未分配"}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5">
                <p className="text-slate-400">心跳</p>
                <p className="mt-0.5 font-bold">{timeAgo(device.lastSeenAt)}</p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href={`/sessions?new=1&deviceId=${encodeURIComponent(device.id)}`} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand-600 px-3 text-xs font-bold text-white">
                <LifeBuoy className="h-4 w-4" />协助
              </Link>
              <Button size="sm" variant="secondary" onClick={() => setInstallDevice(device)}><Download className="h-4 w-4" />安装</Button>
              <Button size="sm" variant="secondary" onClick={() => openDetail(device)}>详情</Button>
            </div>
          </Card>
        ))}
        {filtered.length === 0 && (
          <Card className="p-10 text-center text-sm text-slate-500">没有匹配的设备。</Card>
        )}
      </div>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="添加教室设备" subtitle="建立设备台账和唯一 Agent 接入码；设备初始为离线。">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="设备名称" required>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="例如 ZY301-PC-04" />
          </Field>
          <Field label="所属机房">
            <Select value={form.classroomId} onChange={(e) => setForm({ ...form, classroomId: e.target.value })}>
              <option value="">暂不分配</option>
              {classrooms.map((classroom) => (
                <option key={classroom.id} value={classroom.id}>{classroom.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="主机名">
            <Input value={form.hostname} onChange={(e) => setForm({ ...form, hostname: e.target.value })} placeholder="ZY301-PC04" />
          </Field>
          <Field label="IP 地址">
            <Input value={form.ipAddress} onChange={(e) => setForm({ ...form, ipAddress: e.target.value })} placeholder="192.168.31.14" />
          </Field>
          <Field label="操作系统" className="sm:col-span-2">
            <Input value={form.os} onChange={(e) => setForm({ ...form, os: e.target.value })} />
          </Field>
          <Field label="MAC 地址">
            <Input value={form.macAddress} onChange={(e) => setForm({ ...form, macAddress: e.target.value })} placeholder="AA:BB:CC:DD:EE:FF" />
          </Field>
          <Field label="备注">
            <Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="还原卡、特殊软件等" />
          </Field>
        </div>
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setAddOpen(false)}>取消</Button>
          <Button onClick={createDevice} disabled={submitting}>{submitting ? "正在创建…" : "创建设备与接入码"}</Button>
        </div>
      </Modal>

      <Modal open={Boolean(installDevice)} onClose={() => setInstallDevice(null)} title="创建软件安装任务" subtitle={installDevice ? `目标：${installDevice.name} · ${installDevice.ipAddress ?? "未配置 IP"}` : undefined}>
        <div className="space-y-4">
          <Notice tone="amber">
            <Info className="mt-0.5 h-4.5 w-4.5 shrink-0" />
            <span>这里创建的是可审计任务。演示环境不会真正安装软件；接入校内软件源、域策略或签名 Agent 后才能执行系统级安装。</span>
          </Notice>
          <Field label="软件名称" required>
            <Input value={installForm.packageName} onChange={(e) => setInstallForm({ ...installForm, packageName: e.target.value })} placeholder="例如 WPS Office 教育版" />
          </Field>
          <Field label="软件包 ID / 安装命令标识" hint="可填写 winget ID、校内软件源包名或配置管理系统中的软件编号。">
            <Input value={installForm.packageId} onChange={(e) => setInstallForm({ ...installForm, packageId: e.target.value })} placeholder="例如 Kingsoft.WPSOffice" />
          </Field>
          <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={installForm.silent}
              onChange={(e) => setInstallForm({ ...installForm, silent: e.target.checked })}
              className="h-4.5 w-4.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            />
            使用静默安装参数，并在完成后回执版本号
          </label>
        </div>
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setInstallDevice(null)}>取消</Button>
          <Button
            disabled={!installForm.packageName.trim() || busyKey === `${installDevice?.id}-install_application`}
            onClick={async () => {
              if (!installDevice) return;
              await createJob(installDevice, "install_application", {
                title: `安装 ${installForm.packageName.trim()}`,
                payload: { ...installForm, requestedAt: new Date().toISOString() },
              });
              setInstallDevice(null);
              setInstallForm({ packageName: "", packageId: "", silent: true });
            }}
          >
            <Download className="h-4.5 w-4.5" />
            加入任务队列
          </Button>
        </div>
      </Modal>

      <Modal
        open={Boolean(detailDevice)}
        onClose={() => setDetailDeviceId(null)}
        title={detailDevice?.name ?? "设备详情"}
        subtitle={detailDevice ? `${detailDevice.os} · ${detailDevice.classroom?.name ?? "未分配机房"}` : undefined}
        className="max-w-4xl"
      >
        {detailDevice && (
          <div className="space-y-6">
            <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
              <div className="grid gap-3 sm:grid-cols-2">
                <InfoItem label="接入码" value={detailDevice.enrollmentCode} mono />
                <InfoItem label="主机名" value={detailDevice.hostname ?? "—"} mono />
                <InfoItem label="IP 地址" value={detailDevice.ipAddress ?? "—"} mono />
                <InfoItem label="MAC 地址" value={detailDevice.macAddress ?? "—"} mono />
                <InfoItem label="Agent 版本" value={detailDevice.agentVersion ?? "未安装"} />
                <InfoItem label="最近心跳" value={formatFullDateTime(detailDevice.lastSeenAt)} />
              </div>
              <div className="flex flex-row flex-wrap gap-2 lg:w-44 lg:flex-col">
                <CopyButton value={detailDevice.enrollmentCode} label="复制接入码" className="flex-1" />
                <Button variant="secondary" onClick={() => heartbeat(detailDevice)} disabled={busyKey === `${detailDevice.id}-heartbeat`} className="flex-1">
                  <HeartPulse className="h-4 w-4 text-rose-600" />模拟心跳
                </Button>
                <Link href={`/sessions?new=1&deviceId=${detailDevice.id}`} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-3 text-sm font-semibold text-white">
                  <LifeBuoy className="h-4 w-4" />发起协助
                </Link>
                <Button variant="ghost" onClick={() => removeDevice(detailDevice)} disabled={busyKey === `${detailDevice.id}-delete`} className="flex-1 text-rose-600 hover:bg-rose-50">
                  <Trash2 className="h-4 w-4" />删除
                </Button>
              </div>
            </div>

            {detailDevice.notes && (
              <div className="rounded-2xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">
                <b className="text-slate-900">备注：</b>{detailDevice.notes}
              </div>
            )}

            <div>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-base font-black text-slate-950">任务与 Agent 回执</h3>
                <Button size="sm" variant="secondary" onClick={() => openDetail(detailDevice)}>刷新任务</Button>
              </div>
              {jobsLoading ? (
                <div className="space-y-2">
                  {[0, 1, 2].map((item) => <div key={item} className="animate-shimmer h-20 rounded-2xl" />)}
                </div>
              ) : detailJobs.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                  暂无任务，可在设备列表中创建安装、重启或快照任务。
                </div>
              ) : (
                <div className="space-y-3">
                  {detailJobs.map((job) => (
                    <div key={job.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-slate-950">{job.title}</p>
                            <JobStatusBadge status={job.status} />
                          </div>
                          <p className="mt-1 text-xs text-slate-500">
                            {jobTypeLabels[job.type] ?? job.type} · 创建于 {formatFullDateTime(job.createdAt)}
                          </p>
                          {job.result && <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">{job.result}</p>}
                        </div>
                        <div className="flex shrink-0 flex-wrap gap-2">
                          {job.status === "queued" && (
                            <Button size="sm" variant="secondary" disabled={busyKey === job.id} onClick={() => updateJob(job, "dispatched", "模拟 Agent 已领取任务。")}>
                              模拟领取
                            </Button>
                          )}
                          {(job.status === "queued" || job.status === "dispatched" || job.status === "running") && (
                            <Button size="sm" disabled={busyKey === job.id} onClick={() => updateJob(job, "completed", "模拟 Agent 执行成功，并已回传结果与时间戳。")}>
                              <CheckCircle2 className="h-4 w-4" />模拟完成
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function InfoItem({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
      <p className="text-xs font-bold uppercase tracking-[0.08em] text-slate-400">{label}</p>
      <p className={cn("mt-1 break-all text-sm font-bold text-slate-800", mono && "font-mono")}>{value}</p>
    </div>
  );
}
