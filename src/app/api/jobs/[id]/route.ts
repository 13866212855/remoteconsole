import { NextResponse } from "next/server";
import { db } from "@/db";
import { auditEvents, remoteJobs } from "@/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

const validStatuses = [
  "queued",
  "dispatched",
  "running",
  "completed",
  "failed",
  "canceled",
] as const;

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    status?: string;
    result?: string;
  };

  const [existing] = await db
    .select()
    .from(remoteJobs)
    .where(eq(remoteJobs.id, id))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "任务不存在" }, { status: 404 });
  }

  const updates: Partial<typeof remoteJobs.$inferInsert> = {};
  if (body.status && (validStatuses as readonly string[]).includes(body.status)) {
    const status = body.status as (typeof validStatuses)[number];
    updates.status = status;
    if (status === "dispatched" || status === "running") {
      updates.dispatchedAt = existing.dispatchedAt ?? new Date();
    }
    if (["completed", "failed", "canceled"].includes(status)) {
      updates.completedAt = new Date();
    }
  }
  if (typeof body.result === "string") updates.result = body.result.trim() || null;

  // 没有可更新字段时跳过 .set({})，避免 Drizzle 抛 "No values to set" 导致 500。
  let job = existing;
  if (Object.keys(updates).length > 0) {
    const [updated] = await db
      .update(remoteJobs)
      .set(updates)
      .where(eq(remoteJobs.id, id))
      .returning();
    job = updated ?? existing;
  }

  await db.insert(auditEvents).values({
    deviceId: job.deviceId,
    actor: "Agent 模拟器",
    action: `job_${job.status}`,
    message:
      body.result?.trim() ||
      `任务状态更新为：${job.status}（原型通过手动回执模拟 Agent）`,
    metadata: { jobId: job.id, status: job.status },
  });

  return NextResponse.json({ job });
}
