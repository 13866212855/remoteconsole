"use client";

import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Code2,
  Download,
  Eye,
  FileCog,
  GitBranch,
  Laptop,
  LockKeyhole,
  Network,
  ShieldCheck,
  TerminalSquare,
  UploadCloud,
  UserCheck,
  Wrench,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, Card, CopyButton, Notice, Select } from "@/components/ui";
import { cn } from "@/lib/utils";

type DeployDevice = {
  id: string;
  name: string;
  enrollmentCode: string;
  ipAddress: string | null;
  status: string;
};

const tabs = [
  { id: "flow", label: "网页协助流程", icon: Eye },
  { id: "agent", label: "Agent / API 接入", icon: TerminalSquare },
  { id: "deploy", label: "批量安装建议", icon: UploadCloud },
  { id: "compliance", label: "合规清单", icon: ClipboardCheck },
] as const;

type TabId = (typeof tabs)[number]["id"];

export default function DeployClient({ devices }: { devices: DeployDevice[] }) {
  const [tab, setTab] = useState<TabId>("flow");
  const [selectedDeviceId, setSelectedDeviceId] = useState(devices[0]?.id ?? "");
  const [serverUrl, setServerUrl] = useState("");
  const [heartbeatState, setHeartbeatState] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [heartbeatMessage, setHeartbeatMessage] = useState("");

  const selectedDevice = devices.find((device) => device.id === selectedDeviceId) ?? devices[0];
  const origin = serverUrl || (typeof window === "undefined" ? "https://support.school.local" : window.location.origin);

  const heartbeatScript = selectedDevice
    ? `powershell -ExecutionPolicy Bypass -File .\\heartbeat-demo.ps1 \`
  -ServerUrl "${origin}" \`
  -EnrollmentCode "${selectedDevice.enrollmentCode}"`
    : "";

  const curlExample = selectedDevice
    ? `curl -X POST "${origin}/api/agent/heartbeat" ^
  -H "Content-Type: application/json" ^
  -d "{\\"enrollmentCode\\":\\"${selectedDevice.enrollmentCode}\\",\\"agentVersion\\":\\"demo-1.0\\"}"`
    : "";

  async function sendHeartbeat() {
    if (!selectedDevice) return;
    setHeartbeatState("loading");
    setHeartbeatMessage("");
    try {
      const response = await fetch("/api/agent/heartbeat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enrollmentCode: selectedDevice.enrollmentCode,
          agentVersion: "deploy-console-demo-1.0",
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "心跳失败");
      setHeartbeatState("success");
      setHeartbeatMessage(`${data.device.name} 已更新为在线，待处理任务 ${data.pendingJobs.length} 个。`);
    } catch (error) {
      setHeartbeatState("error");
      setHeartbeatMessage(error instanceof Error ? error.message : "心跳失败");
    }
  }

  return (
    <div className="space-y-6">
      <section className="animate-fade-up overflow-hidden rounded-[2rem] border border-slate-200/70 bg-white shadow-[0_24px_70px_-44px_rgba(15,23,42,0.45)]">
        <div className="grid lg:grid-cols-[minmax(0,1.2fr)_minmax(360px,.8fr)]">
          <div className="p-6 sm:p-10">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-100 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              结论：设计方向可行，但“打开网页就完全控制电脑”需要分层实现
            </div>
            <h1 className="text-balance mt-5 text-3xl font-black leading-[1.1] tracking-[-0.04em] text-slate-950 sm:text-5xl">
              网页负责连接、授权和观看；
              <span className="bg-gradient-to-r from-brand-600 to-cyan-500 bg-clip-text text-transparent">
                系统级控制交给 Agent
              </span>
            </h1>
            <p className="mt-5 max-w-3xl text-sm leading-7 text-slate-600 sm:text-base">
              浏览器安全模型禁止普通网页读取 OS 级屏幕后台、注入全局键鼠、静默安装软件或绕过 UAC。
              因此最稳妥的校园机房方案是：Web 控制台 + 来访者授权页 + WebRTC 只读协助 + 已签名的局域网管理 Agent，
              或直接集成 RustDesk、MeshCentral、Apache Guacamole、域策略/电子教室等成熟系统。
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link href="/sessions?new=1" className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-brand-600 px-5 text-sm font-bold text-white transition hover:bg-brand-700">
                立即体验网页协助
                <ArrowRight className="h-4.5 w-4.5" />
              </Link>
              <a href="/agent/heartbeat-demo.ps1" download className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 text-sm font-bold text-slate-800 transition hover:bg-slate-50">
                <Download className="h-4.5 w-4.5 text-brand-600" />
                下载心跳示例脚本
              </a>
            </div>
          </div>

          <div className="relative overflow-hidden bg-navy-950 p-7 text-white sm:p-9">
            <div className="bg-grid-dark absolute inset-0 opacity-55" />
            <div className="absolute -right-20 top-10 h-64 w-64 rounded-full bg-brand-500/25 blur-3xl" />
            <div className="relative space-y-4">
              {[
                { icon: Eye, title: "纯网页现在能做", text: "邀请码、知情同意、WebRTC 屏幕共享、聊天、状态轮询、审计。", tone: "text-cyan-300 bg-cyan-300/10" },
                { icon: Wrench, title: "需要 Agent 才能做", text: "全局键鼠、静默装软件、重启/唤醒、UAC、还原卡、后台截屏和资产采集。", tone: "text-amber-300 bg-amber-300/10" },
                { icon: ShieldCheck, title: "学校落地必须满足", text: "明确授权、设备身份、加密传输、操作审计、保留期限和最小权限。", tone: "text-emerald-300 bg-emerald-300/10" },
              ].map((item) => (
                <div key={item.title} className="rounded-3xl border border-white/10 bg-white/[0.06] p-5 backdrop-blur">
                  <div className={cn("inline-grid h-10 w-10 place-items-center rounded-2xl", item.tone)}>
                    <item.icon className="h-5 w-5" />
                  </div>
                  <h2 className="mt-3 font-black">{item.title}</h2>
                  <p className="mt-1.5 text-sm leading-6 text-slate-300">{item.text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {[
          {
            icon: UserCheck,
            title: "临时老师/会议室电脑",
            text: "对方打开链接 → 填写姓名 → 勾选授权 → 共享屏幕。适合一次性帮助，无需提前安装。",
            action: "体验邀请页",
            href: "/sessions",
          },
          {
            icon: Laptop,
            title: "固定教室机房",
            text: "通过域策略、电子教室软件、还原卡厂商通道或软件分发平台安装正式 Agent，使用设备接入码注册。",
            action: "查看接入 API",
            tab: "agent" as TabId,
          },
          {
            icon: Network,
            title: "跨 VLAN / 校园网",
            text: "确保控制台、信令 API、WebRTC 媒体或 TURN 服务可达；纯局域网可使用内网 STUN/TURN 或自研信令。",
            action: "查看部署建议",
            tab: "deploy" as TabId,
          },
        ].map((card) => (
          <Card key={card.title} className="flex flex-col p-6 transition hover:-translate-y-0.5 hover:shadow-[0_24px_60px_-36px_rgba(15,23,42,0.5)]">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-700">
              <card.icon className="h-6 w-6" />
            </div>
            <h2 className="mt-5 text-lg font-black tracking-tight text-slate-950">{card.title}</h2>
            <p className="mt-2 flex-1 text-sm leading-6 text-slate-600">{card.text}</p>
            {card.href ? (
              <Link href={card.href} className="mt-5 inline-flex items-center gap-1.5 text-sm font-black text-brand-700 hover:text-brand-800">
                {card.action}<ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <button type="button" onClick={() => card.tab && setTab(card.tab)} className="mt-5 inline-flex items-center gap-1.5 text-left text-sm font-black text-brand-700 hover:text-brand-800">
                {card.action}<ArrowRight className="h-4 w-4" />
              </button>
            )}
          </Card>
        ))}
      </section>

      <Card className="overflow-hidden">
        <div className="flex gap-1 overflow-x-auto border-b border-slate-100 bg-slate-50/70 p-2">
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={cn(
                  "inline-flex h-11 shrink-0 items-center gap-2 rounded-2xl px-4 text-sm font-bold transition",
                  active ? "bg-white text-brand-700 shadow-sm ring-1 ring-slate-200/70" : "text-slate-500 hover:bg-white/70 hover:text-slate-900",
                )}
              >
                <item.icon className="h-4.5 w-4.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="p-5 sm:p-8">
          {tab === "flow" && (
            <div className="space-y-6">
              <div className="grid gap-4 lg:grid-cols-5">
                {[
                  { icon: FileCog, title: "1. 建档/生成邀请", text: "在设备机房绑定教室机，或直接创建 6 位协助码。" },
                  { icon: UserCheck, title: "2. 来访者授权", text: "老师打开链接，填写姓名并勾选知情同意。" },
                  { icon: Eye, title: "3. WebRTC 屏幕共享", text: "浏览器采集屏幕，经信令交换 SDP/ICE，管理员观看。" },
                  { icon: TerminalSquare, title: "4. Agent 执行运维", text: "正式 Agent 长轮询/订阅签名任务，执行安装、重启等。" },
                  { icon: ClipboardCheck, title: "5. 审计与复盘", text: "授权、消息、任务状态、完成回执和结束时间入库。" },
                ].map((step) => (
                  <div key={step.title} className="rounded-3xl border border-slate-200/80 bg-gradient-to-b from-white to-slate-50 p-5">
                    <div className="grid h-11 w-11 place-items-center rounded-2xl bg-navy-900 text-cyan-200">
                      <step.icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 text-sm font-black leading-5 text-slate-950">{step.title}</h3>
                    <p className="mt-2 text-xs leading-5 text-slate-600">{step.text}</p>
                  </div>
                ))}
              </div>
              <Notice tone="blue">
                <Network className="mt-0.5 h-4.5 w-4.5 shrink-0" />
                <span>
                  同一局域网内，WebRTC 通常可通过主机候选地址直接连接；跨 VLAN 或跨校区时，需要放通控制台 HTTP/HTTPS、
                  信令接口以及 WebRTC 媒体端口，必要时部署内网 TURN 中继。
                </span>
              </Notice>
              <div className="flex flex-wrap gap-3">
                <Link href="/join/246810" target="_blank"><Button variant="secondary">打开演示邀请页</Button></Link>
                <Link href="/sessions/246810" target="_blank"><Button>进入演示管理员控制台</Button></Link>
              </div>
            </div>
          )}

          {tab === "agent" && (
            <div className="grid gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
              <div className="space-y-4">
                <label className="block space-y-2">
                  <span className="text-sm font-black text-slate-800">选择演示设备</span>
                  <Select value={selectedDeviceId} onChange={(event) => setSelectedDeviceId(event.target.value)}>
                    {devices.map((device) => (
                      <option key={device.id} value={device.id}>
                        {device.name} · {device.enrollmentCode}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="block space-y-2">
                  <span className="text-sm font-black text-slate-800">控制台访问地址</span>
                  <input
                    value={serverUrl}
                    onChange={(event) => setServerUrl(event.target.value)}
                    placeholder={typeof window === "undefined" ? "https://support.school.local" : window.location.origin}
                    className="h-11 w-full rounded-xl border border-slate-200 px-3.5 font-mono text-sm shadow-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10"
                  />
                </label>
                <Button onClick={sendHeartbeat} disabled={heartbeatState === "loading" || !selectedDevice} className="w-full">
                  <Network className="h-4.5 w-4.5" />
                  {heartbeatState === "loading" ? "正在发送心跳…" : "发送一次模拟心跳"}
                </Button>
                {heartbeatState === "success" && (
                  <Notice tone="green"><CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0" />{heartbeatMessage}</Notice>
                )}
                {heartbeatState === "error" && (
                  <Notice tone="red"><XCircle className="mt-0.5 h-4.5 w-4.5 shrink-0" />{heartbeatMessage}</Notice>
                )}
                <Notice tone="amber">
                  <LockKeyhole className="mt-0.5 h-4.5 w-4.5 shrink-0" />
                  <span>接入码只是演示能力令牌。生产环境应改为每设备随机密钥、HTTPS/mTLS、时间戳签名、任务白名单和防重放。</span>
                </Notice>
              </div>

              <div className="space-y-4">
                <CodeBlock title="PowerShell 心跳示例（不执行远程命令）" code={heartbeatScript} />
                <CodeBlock title="curl 调用心跳 API" code={curlExample} />
                <div className="rounded-3xl border border-slate-200 bg-slate-950 p-5 text-sm leading-7 text-slate-300">
                  <p className="font-black text-white">推荐正式 Agent 接口职责</p>
                  <ul className="mt-2 list-disc space-y-1 pl-5">
                    <li><code className="text-cyan-200">POST /api/agent/heartbeat</code>：上报在线状态、版本、IP、资产摘要。</li>
                    <li><code className="text-cyan-200">GET /api/agent/jobs</code>：拉取该设备已签名且在维护窗口内的任务。</li>
                    <li><code className="text-cyan-200">POST /api/agent/jobs/:id/result</code>：回传退出码、日志摘要和截图引用。</li>
                    <li>远控画面/键鼠建议走 RustDesk、MeshCentral、Guacamole 或自研 WebRTC DataChannel + 桌面捕获服务。</li>
                  </ul>
                </div>
              </div>
            </div>
          )}

          {tab === "deploy" && (
            <div className="space-y-6">
              <div className="grid gap-4 lg:grid-cols-2">
                <DeployOption
                  icon={GitBranch}
                  title="Windows 域 / 组策略（AD + GPO）"
                  steps={[
                    "把教室计算机按机房加入组织单位（OU），绑定计算机组而不是个人账号。",
                    "通过 GPO 启动脚本或软件分发策略安装正式 Agent / RustDesk / Mesh Agent。",
                    "为 Agent 配置校内服务器地址、设备注册密钥、维护窗口和自动更新策略。",
                    "先在一间教室灰度，验证还原卡、防火墙、UAC、杀软和开机自启。",
                  ]}
                />
                <DeployOption
                  icon={UploadCloud}
                  title="电子教室 / 还原卡 / 同传系统"
                  steps={[
                    "在母机或维护模式中安装 Agent，并配置为还原白名单目录或持久化分区。",
                    "使用网络同传/增量拷贝部署到同型号教室机，避免每台手动点击。",
                    "计算机名、IP、MAC 和接入码需在首次启动脚本中自动注册，避免克隆冲突。",
                    "软件分发优先使用校内镜像源，减少出口带宽和版本不一致。",
                  ]}
                />
                <DeployOption
                  icon={TerminalSquare}
                  title="命令行 / 软件源（示例方向）"
                  steps={[
                    "可使用 winget、Chocolatey、Scoop、Configuration Manager 或校内软件仓库。",
                    "示例：winget install --id RustDesk.RustDesk -e --silent（正式部署前先在测试机验证包 ID、参数和许可）。",
                    "远控服务器配置、无人值守密码和证书不应硬编码在公开脚本中。",
                    "安装后用本控制台的心跳 API 或 Agent 日志确认设备上线。",
                  ]}
                />
                <DeployOption
                  icon={ShieldCheck}
                  title="成熟远程运维平台"
                  steps={[
                    "RustDesk 自建服务器：适合跨平台远程桌面和文件传输，需做好密钥与版本管理。",
                    "MeshCentral：适合设备台账、远程桌面、终端和批量管理，可本地化部署。",
                    "Apache Guacamole：适合通过浏览器接 RDP/VNC/SSH，但仍需目标机开启对应服务。",
                    "学校已有域管、EDU、极域/噢易等平台时，优先通过官方 API 或分发通道集成。",
                  ]}
                />
              </div>
              <Notice tone="red">
                <ShieldCheck className="mt-0.5 h-4.5 w-4.5 shrink-0" />
                <span>
                  不要把隐藏运行、绕过 UAC、静默植入或规避杀毒软件作为设计目标。学校运维应在资产制度、教师告知和审计范围内进行；
                  对非学校自有设备，必须取得设备所有人或使用人的明确授权。
                </span>
              </Notice>
            </div>
          )}

          {tab === "compliance" && (
            <div className="grid gap-4 md:grid-cols-2">
              {[
                { title: "授权与告知", text: "首次进入页面明确显示协助事由、共享范围、录制/审计策略；由来访者主动勾选同意。" },
                { title: "最小权限", text: "网页端只持有协助会话能力；Agent 任务按角色、设备组、时间窗和操作类型授权。" },
                { title: "身份与设备", text: "管理员使用学校 SSO/强密码/MFA；教室设备使用唯一密钥或证书，接入码不能长期作为唯一凭证。" },
                { title: "加密与网络", text: "生产环境启用 HTTPS/WSS；WebRTC 使用 DTLS-SRTP，跨网部署 TURN；Agent API 使用签名和防重放。" },
                { title: "审计与留存", text: "记录谁创建会话、谁授权、共享起止、执行了哪些任务、结果回执和结束时间，并限制日志访问。" },
                { title: "数据最小化", text: "默认不录制屏幕、不保存私人文件；截图/录像需单独告知、加密存储并设置过期删除。" },
                { title: "可撤回与退出", text: "来访者可随时停止屏幕共享；Agent 应显示明显的远程运维状态，支持断开和卸载。" },
                { title: "漏洞与更新", text: "及时更新 Next.js、PostgreSQL、远控服务和 Agent；定期轮换密钥、检查异常会话和失败登录。" },
              ].map((item) => (
                <div key={item.title} className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm">
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="h-5.5 w-5.5 text-emerald-600" />
                    <h3 className="font-black text-slate-950">{item.title}</h3>
                  </div>
                  <p className="mt-3 text-sm leading-6 text-slate-600">{item.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

function CodeBlock({ title, code }: { title: string; code: string }) {
  return (
    <div className="overflow-hidden rounded-3xl border border-slate-800 bg-slate-950 shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <p className="flex min-w-0 items-center gap-2 text-xs font-bold text-slate-300">
          <Code2 className="h-4 w-4 text-cyan-300" />
          <span className="truncate">{title}</span>
        </p>
        <CopyButton value={code} label="复制" className="!h-8 !bg-white/10 !px-2.5 !text-xs !text-white hover:!bg-white/20" />
      </div>
      <pre className="overflow-x-auto px-4 py-4 font-mono text-xs leading-6 text-cyan-50">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function DeployOption({
  icon: Icon,
  title,
  steps,
}: {
  icon: typeof Laptop;
  title: string;
  steps: string[];
}) {
  return (
    <div className="rounded-3xl border border-slate-200/80 bg-gradient-to-b from-white to-slate-50/70 p-6">
      <div className="flex items-center gap-3">
        <div className="grid h-11 w-11 place-items-center rounded-2xl bg-brand-50 text-brand-700">
          <Icon className="h-5.5 w-5.5" />
        </div>
        <h3 className="text-base font-black tracking-tight text-slate-950">{title}</h3>
      </div>
      <ol className="mt-4 space-y-3">
        {steps.map((step, index) => (
          <li key={step} className="flex gap-3 text-sm leading-6 text-slate-600">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-navy-900 text-[11px] font-black text-white">
              {index + 1}
            </span>
            {step}
          </li>
        ))}
      </ol>
    </div>
  );
}
