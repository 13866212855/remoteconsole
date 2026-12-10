import { NextResponse } from "next/server";
import { db } from "@/db";
import { devices, remoteJobs } from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    enrollmentCode?: string;
    agentVersion?: string;
  } | null;

  const enrollmentCode = body?.enrollmentCode?.trim();
  if (!enrollmentCode) {
    return NextResponse.json({ error: "缺少 enrollmentCode" }, { status: 400 });
  }

  const [device] = await db
    .select()
    .from(devices)
    .where(eq(devices.enrollmentCode, enrollmentCode))
    .limit(1);

  if (!device) {
    return NextResponse.json({ error: "接入码无效，请先在控制台建档" }, { status: 404 });
  }

  const [updated] = await db
    .update(devices)
    .set({
      status: "online",
      lastSeenAt: new Date(),
      agentVersion: body?.agentVersion?.trim() || device.agentVersion,
    })
    .where(eq(devices.id, device.id))
    .returning();

  const pendingJobs = await db
    .select()
    .from(remoteJobs)
    .where(
      and(
        eq(remoteJobs.deviceId, device.id),
        inArray(remoteJobs.status, ["queued", "dispatched"]),
      ),
    )
    .orderBy(remoteJobs.createdAt)
    .limit(20);

  return NextResponse.json({
    ok: true,
    serverTime: new Date().toISOString(),
    device: {
      id: updated.id,
      name: updated.name,
      status: updated.status,
      enrollmentCode: updated.enrollmentCode,
    },
    pendingJobs,
    note: "该接口演示 Agent 心跳与任务拉取；生产环境应使用 HTTPS、设备密钥和服务端签名任务。",
  });
}
