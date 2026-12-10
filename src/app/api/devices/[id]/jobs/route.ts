import { NextResponse } from "next/server";
import { db } from "@/db";
import { auditEvents, devices, remoteJobs } from "@/db/schema";
import { allowedJobTypes, jobTypeLabels } from "@/lib/labels";
import { desc, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const jobs = await db.query.remoteJobs.findMany({
    where: eq(remoteJobs.deviceId, id),
    orderBy: [desc(remoteJobs.createdAt)],
    limit: 50,
  });
  return NextResponse.json({ jobs });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as {
    type?: string;
    title?: string;
    payload?: Record<string, unknown>;
    requestedBy?: string;
  } | null;

  const device = await db.query.devices.findFirst({
    where: eq(devices.id, id),
  });
  if (!device) {
    return NextResponse.json({ error: "设备不存在" }, { status: 404 });
  }

  const type = body?.type ?? "";
  if (!(allowedJobTypes as readonly string[]).includes(type)) {
    return NextResponse.json({ error: "不支持的任务类型" }, { status: 400 });
  }

  const title = body?.title?.trim() || jobTypeLabels[type] || "远程任务";
  const payload = body?.payload && typeof body.payload === "object" ? body.payload : {};

  const [job] = await db
    .insert(remoteJobs)
    .values({
      deviceId: id,
      type,
      title,
      payload,
      requestedBy: body?.requestedBy?.trim() || "运维管理员",
      status: "queued",
    })
    .returning();

  await db.insert(auditEvents).values({
    deviceId: id,
    actor: body?.requestedBy?.trim() || "管理员",
    action: "job_created",
    message: `创建任务：${title}`,
    metadata: { jobId: job.id, type, payload },
  });

  return NextResponse.json({ job }, { status: 201 });
}
