import { randomInt } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { auditEvents, devices } from "@/db/schema";
import { desc, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  const rows = await db.query.devices.findMany({
    with: { classroom: true },
    orderBy: [desc(devices.createdAt)],
  });
  return NextResponse.json({ devices: rows });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    name?: string;
    classroomId?: string | null;
    hostname?: string;
    os?: string;
    ipAddress?: string;
    macAddress?: string;
    notes?: string;
  } | null;

  const name = body?.name?.trim();
  if (!name) {
    return NextResponse.json({ error: "设备名称为必填项" }, { status: 400 });
  }

  let enrollmentCode = "";
  for (let attempt = 0; attempt < 12; attempt += 1) {
    enrollmentCode = `EN-${randomInt(100000, 1_000_000)}`;
    const existing = await db
      .select({ id: devices.id })
      .from(devices)
      .where(eq(devices.enrollmentCode, enrollmentCode))
      .limit(1);
    if (existing.length === 0) break;
  }

  const [device] = await db
    .insert(devices)
    .values({
      name,
      classroomId: body?.classroomId || null,
      hostname: body?.hostname?.trim() || null,
      os: body?.os?.trim() || "Windows 11 教育版",
      ipAddress: body?.ipAddress?.trim() || null,
      macAddress: body?.macAddress?.trim() || null,
      notes: body?.notes?.trim() || null,
      enrollmentCode,
      status: "offline",
    })
    .returning();

  await db.insert(auditEvents).values({
    deviceId: device.id,
    actor: "管理员",
    action: "device_registered",
    message: `设备建档：${device.name}，接入码 ${device.enrollmentCode}`,
    metadata: { enrollmentCode },
  });

  return NextResponse.json({ device }, { status: 201 });
}
