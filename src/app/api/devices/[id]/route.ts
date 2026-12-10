import { NextResponse } from "next/server";
import { db } from "@/db";
import { devices } from "@/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

const validStatuses = ["online", "offline", "maintenance"] as const;

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as Partial<
    typeof devices.$inferInsert
  >;

  const updates: Partial<typeof devices.$inferInsert> = {};

  if (typeof body.name === "string" && body.name.trim()) updates.name = body.name.trim();
  if (typeof body.hostname === "string") updates.hostname = body.hostname.trim() || null;
  if (typeof body.os === "string" && body.os.trim()) updates.os = body.os.trim();
  if (typeof body.ipAddress === "string") updates.ipAddress = body.ipAddress.trim() || null;
  if (typeof body.macAddress === "string") updates.macAddress = body.macAddress.trim() || null;
  if (typeof body.notes === "string") updates.notes = body.notes.trim() || null;
  if (typeof body.agentVersion === "string") updates.agentVersion = body.agentVersion.trim() || null;
  if (body.status && (validStatuses as readonly string[]).includes(body.status)) {
    updates.status = body.status as (typeof validStatuses)[number];
    if (body.status === "online") updates.lastSeenAt = new Date();
  }

  // 没有可更新字段时跳过 .set({})，避免 Drizzle 抛 "No values to set" 导致 500。
  let device;
  if (Object.keys(updates).length > 0) {
    const [updated] = await db
      .update(devices)
      .set(updates)
      .where(eq(devices.id, id))
      .returning();
    device = updated;
  } else {
    device = await db.query.devices.findFirst({ where: eq(devices.id, id) });
  }

  if (!device) {
    return NextResponse.json({ error: "设备不存在" }, { status: 404 });
  }

  return NextResponse.json({ device });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const [device] = await db.delete(devices).where(eq(devices.id, id)).returning({
    id: devices.id,
  });

  if (!device) {
    return NextResponse.json({ error: "设备不存在" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
