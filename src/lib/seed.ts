import { db } from "@/db";
import { ensureSchema } from "@/db/migrate";
import {
  auditEvents,
  classrooms,
  devices,
  remoteJobs,
  supportSessions,
} from "@/db/schema";

let seedPromise: Promise<void> | null = null;

export function ensureSeed(): Promise<void> {
  if (!seedPromise) {
    seedPromise = seed().catch((error) => {
      seedPromise = null;
      throw error;
    });
  }
  return seedPromise;
}

async function seed() {
  // 新部署的库是空的，先幂等建表，再播种，避免首页因缺表报 500。
  await ensureSchema();

  const existing = await db
    .select({ id: classrooms.id })
    .from(classrooms)
    .limit(1);

  if (existing.length > 0) return;

  const now = Date.now();
  const minutesAgo = (value: number) => new Date(now - value * 60_000);
  const hoursAgo = (value: number) => new Date(now - value * 3_600_000);
  const hoursAhead = (value: number) => new Date(now + value * 3_600_000);

  await db.insert(classrooms).values([
    {
      id: "cls-zhiyuan-301",
      name: "致远楼 301 计算机教室",
      campus: "致远校区",
      roomNumber: "301",
      subnet: "192.168.31.0/24",
      adminName: "王老师",
      notes: "上课时段优先使用网页协助；批量软件分发安排在课间或放学后。",
      createdAt: daysAgo(12),
    },
    {
      id: "cls-mingde-202",
      name: "明德楼 202 电子阅览室",
      campus: "明德校区",
      roomNumber: "202",
      subnet: "192.168.22.0/24",
      adminName: "李老师",
      notes: "还原卡环境，系统级安装需先切换到维护模式。",
      createdAt: daysAgo(9),
    },
    {
      id: "cls-shiyan-504",
      name: "实验楼 504 创客教室",
      campus: "理工校区",
      roomNumber: "504",
      subnet: "192.168.50.0/24",
      adminName: "赵老师",
      notes: "包含图形工作站和物联网实验终端。",
      createdAt: daysAgo(6),
    },
  ]);

  await db.insert(devices).values([
    {
      id: "dev-zy301-teacher",
      classroomId: "cls-zhiyuan-301",
      name: "ZY301-教师机",
      hostname: "ZY301-T01",
      os: "Windows 11 教育版 23H2",
      ipAddress: "192.168.31.10",
      macAddress: "D8:3A:DD:11:21:01",
      status: "online",
      agentVersion: "LAN Support Agent 2.4.1",
      enrollmentCode: "EN-310001",
      lastSeenAt: minutesAgo(1),
      notes: "连接投影和课堂管理服务。",
      createdAt: daysAgo(12),
    },
    {
      id: "dev-zy301-pc01",
      classroomId: "cls-zhiyuan-301",
      name: "ZY301-PC-01",
      hostname: "ZY301-PC01",
      os: "Windows 11 教育版 23H2",
      ipAddress: "192.168.31.11",
      macAddress: "D8:3A:DD:11:21:11",
      status: "online",
      agentVersion: "LAN Support Agent 2.4.1",
      enrollmentCode: "EN-310011",
      lastSeenAt: minutesAgo(3),
      createdAt: daysAgo(12),
    },
    {
      id: "dev-zy301-pc02",
      classroomId: "cls-zhiyuan-301",
      name: "ZY301-PC-02",
      hostname: "ZY301-PC02",
      os: "Windows 11 教育版 23H2",
      ipAddress: "192.168.31.12",
      macAddress: "D8:3A:DD:11:21:12",
      status: "online",
      agentVersion: "LAN Support Agent 2.4.0",
      enrollmentCode: "EN-310012",
      lastSeenAt: minutesAgo(6),
      createdAt: daysAgo(12),
    },
    {
      id: "dev-zy301-pc03",
      classroomId: "cls-zhiyuan-301",
      name: "ZY301-PC-03",
      hostname: "ZY301-PC03",
      os: "Windows 10 教育版 22H2",
      ipAddress: "192.168.31.13",
      macAddress: "D8:3A:DD:11:21:13",
      status: "maintenance",
      agentVersion: "LAN Support Agent 2.3.8",
      enrollmentCode: "EN-310013",
      lastSeenAt: hoursAgo(3),
      notes: "等待更换硬盘保护卡策略。",
      createdAt: daysAgo(11),
    },
    {
      id: "dev-md202-pc01",
      classroomId: "cls-mingde-202",
      name: "MD202-PC-01",
      hostname: "MD202-PC01",
      os: "Windows 11 教育版 24H2",
      ipAddress: "192.168.22.21",
      macAddress: "C0:25:A5:88:42:21",
      status: "online",
      agentVersion: "LAN Support Agent 2.4.1",
      enrollmentCode: "EN-220021",
      lastSeenAt: minutesAgo(8),
      createdAt: daysAgo(9),
    },
    {
      id: "dev-md202-pc02",
      classroomId: "cls-mingde-202",
      name: "MD202-PC-02",
      hostname: "MD202-PC02",
      os: "Windows 11 教育版 24H2",
      ipAddress: "192.168.22.22",
      macAddress: "C0:25:A5:88:42:22",
      status: "offline",
      agentVersion: "LAN Support Agent 2.4.1",
      enrollmentCode: "EN-220022",
      lastSeenAt: hoursAgo(19),
      notes: "放学后正常关机。",
      createdAt: daysAgo(9),
    },
    {
      id: "dev-sy504-pc01",
      classroomId: "cls-shiyan-504",
      name: "SY504-图形工作站-01",
      hostname: "SY504-WS01",
      os: "Ubuntu 24.04 LTS + Windows 11",
      ipAddress: "192.168.50.51",
      macAddress: "3C:52:82:7A:90:51",
      status: "online",
      agentVersion: "LAN Support Agent 2.4.1",
      enrollmentCode: "EN-500051",
      lastSeenAt: minutesAgo(2),
      createdAt: daysAgo(6),
    },
    {
      id: "dev-sy504-pc02",
      classroomId: "cls-shiyan-504",
      name: "SY504-PC-02",
      hostname: "SY504-PC02",
      os: "Windows 11 教育版 23H2",
      ipAddress: "192.168.50.52",
      macAddress: "3C:52:82:7A:90:52",
      status: "offline",
      agentVersion: null,
      enrollmentCode: "EN-500052",
      lastSeenAt: daysAgo(2),
      notes: "新入库设备，尚未完成 Agent 安装。",
      createdAt: daysAgo(2),
    },
  ]);

  await db.insert(supportSessions).values([
    {
      id: "ses-demo-246810",
      code: "246810",
      title: "致远楼 301 课堂软件支持",
      guestName: "王老师",
      deviceId: "dev-zy301-teacher",
      status: "waiting",
      purpose: "演示来访者打开网页、知情授权、屏幕共享和协助审计。",
      consent: false,
      expiresAt: hoursAhead(2),
      createdAt: minutesAgo(12),
    },
    {
      id: "ses-history-135790",
      code: "135790",
      title: "明德楼 202 打印机映射",
      guestName: "李老师",
      deviceId: "dev-md202-pc01",
      status: "ended",
      purpose: "协助添加网络打印机并验证扫描路径。",
      consent: true,
      consentAt: hoursAgo(29),
      startedAt: hoursAgo(29),
      endedAt: hoursAgo(28),
      expiresAt: hoursAgo(27),
      createdAt: hoursAgo(30),
    },
  ]);

  await db.insert(remoteJobs).values([
    {
      id: "job-office-001",
      deviceId: "dev-zy301-pc01",
      type: "install_application",
      title: "安装 Office 教育版",
      payload: { packageId: "Microsoft.Office.Education", version: "2024" },
      status: "running",
      requestedBy: "王老师",
      dispatchedAt: minutesAgo(18),
      createdAt: minutesAgo(24),
      updatedAt: minutesAgo(18),
    },
    {
      id: "job-restart-002",
      deviceId: "dev-md202-pc01",
      type: "restart",
      title: "重启并切换到维护模式",
      payload: { delaySeconds: 30, bootMode: "maintenance" },
      status: "queued",
      requestedBy: "李老师",
      createdAt: minutesAgo(46),
      updatedAt: minutesAgo(46),
    },
    {
      id: "job-class-003",
      deviceId: "dev-zy301-teacher",
      type: "install_application",
      title: "部署课堂管理端",
      payload: { packageId: "ClassroomManager.SchoolEdition", version: "8.2.0" },
      status: "completed",
      result: "已通过校园软件源完成安装，课堂管理服务心跳正常。",
      requestedBy: "运维管理员",
      dispatchedAt: hoursAgo(6),
      completedAt: hoursAgo(5),
      createdAt: hoursAgo(7),
      updatedAt: hoursAgo(5),
    },
    {
      id: "job-snapshot-004",
      deviceId: "dev-sy504-pc01",
      type: "screenshot",
      title: "课后屏幕快照巡检",
      payload: { reason: "课后设备状态巡检" },
      status: "completed",
      result: "Agent 已记录屏幕快照任务回执；原型不保存真实屏幕图像。",
      requestedBy: "赵老师",
      dispatchedAt: hoursAgo(26),
      completedAt: hoursAgo(26),
      createdAt: hoursAgo(27),
      updatedAt: hoursAgo(26),
    },
  ]);

  await db.insert(auditEvents).values([
    {
      sessionId: "ses-demo-246810",
      deviceId: "dev-zy301-teacher",
      actor: "系统",
      action: "session_created",
      message: "创建协助码 246810，等待来访者打开授权页。",
      createdAt: minutesAgo(12),
    },
    {
      sessionId: "ses-history-135790",
      deviceId: "dev-md202-pc01",
      actor: "李老师",
      action: "consent_granted",
      message: "来访者勾选知情同意并加入协助。",
      createdAt: hoursAgo(30),
    },
    {
      sessionId: "ses-history-135790",
      deviceId: "dev-md202-pc01",
      actor: "管理员",
      action: "session_ended",
      message: "打印机映射验证完成，协助会话关闭。",
      createdAt: hoursAgo(28),
    },
    {
      deviceId: "dev-zy301-pc01",
      actor: "王老师",
      action: "job_created",
      message: "创建任务：安装 Office 教育版。",
      metadata: { jobId: "job-office-001" },
      createdAt: minutesAgo(24),
    },
    {
      deviceId: "dev-zy301-pc01",
      actor: "Agent",
      action: "job_dispatched",
      message: "教室机 Agent 已领取安装任务并开始执行。",
      metadata: { jobId: "job-office-001" },
      createdAt: minutesAgo(18),
    },
    {
      deviceId: "dev-md202-pc01",
      actor: "李老师",
      action: "job_created",
      message: "创建任务：重启并切换到维护模式。",
      metadata: { jobId: "job-restart-002" },
      createdAt: minutesAgo(46),
    },
    {
      deviceId: "dev-zy301-teacher",
      actor: "Agent",
      action: "job_completed",
      message: "课堂管理端部署完成，版本 8.2.0。",
      metadata: { jobId: "job-class-003" },
      createdAt: hoursAgo(5),
    },
  ]);
}

function daysAgo(value: number) {
  return new Date(Date.now() - value * 86_400_000);
}
