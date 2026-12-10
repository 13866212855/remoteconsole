import { NextResponse } from "next/server";
import { db } from "@/db";
import { devices, remoteJobs } from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";

export const dynamic = "force-dynamic";

/**
 * Agent 拉取待执行任务。
 * 领取后状态置为 dispatched，避免多个 Agent 重复执行。
 */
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
    return NextResponse.json({ error: "接入码无效" }, { status: 404 });
  }

  await db
    .update(devices)
    .set({
      status: "online",
      lastSeenAt: new Date(),
      agentVersion: body?.agentVersion?.trim() || device.agentVersion,
    })
    .where(eq(devices.id, device.id));

  const jobs = await db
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

  // 标记已下发
  for (const job of jobs) {
    if (job.status === "queued") {
      await db
        .update(remoteJobs)
        .set({ status: "dispatched", dispatchedAt: new Date() })
        .where(eq(remoteJobs.id, job.id));
    }
  }

  return NextResponse.json({
    ok: true,
    device: { id: device.id, name: device.name },
    jobs: jobs.map((job) => ({
      id: job.id,
      type: job.type,
      title: job.title,
      payload: job.payload,
    })),
  });
}
