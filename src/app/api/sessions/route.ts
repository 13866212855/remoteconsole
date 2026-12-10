import { randomInt } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { auditEvents, devices, supportSessions } from "@/db/schema";
import { desc, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  const sessions = await db.query.supportSessions.findMany({
    with: { device: { with: { classroom: true } } },
    orderBy: [desc(supportSessions.createdAt)],
  });
  return NextResponse.json({ sessions });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    title?: string;
    guestName?: string;
    deviceId?: string | null;
    purpose?: string;
    ttlMinutes?: number;
  } | null;

  let deviceId: string | null = null;
  if (body?.deviceId) {
    const device = await db
      .select({ id: devices.id })
      .from(devices)
      .where(eq(devices.id, body.deviceId))
      .limit(1);
    if (device.length === 0) {
      return NextResponse.json({ error: "绑定设备不存在" }, { status: 400 });
    }
    deviceId = body.deviceId;
  }

  let code = "";
  for (let attempt = 0; attempt < 16; attempt += 1) {
    code = String(randomInt(100000, 1_000_000));
    const existing = await db
      .select({ id: supportSessions.id })
      .from(supportSessions)
      .where(eq(supportSessions.code, code))
      .limit(1);
    if (existing.length === 0) break;
  }

  const ttlMinutes =
    Number.isFinite(body?.ttlMinutes) && (body?.ttlMinutes ?? 0) > 0
      ? Math.min(24 * 60, Number(body?.ttlMinutes))
      : 120;

  const [session] = await db
    .insert(supportSessions)
    .values({
      code,
      title: body?.title?.trim() || "临时远程协助",
      guestName: body?.guestName?.trim() || null,
      deviceId,
      purpose: body?.purpose?.trim() || null,
      status: "waiting",
      consent: false,
      expiresAt: new Date(Date.now() + ttlMinutes * 60_000),
    })
    .returning();

  await db.insert(auditEvents).values({
    sessionId: session.id,
    deviceId,
    actor: "管理员",
    action: "session_created",
    message: `创建协助码 ${session.code}，等待来访者打开授权页。`,
    metadata: { code: session.code, ttlMinutes },
  });

  return NextResponse.json({ session }, { status: 201 });
}
