import { NextResponse } from "next/server";
import { db } from "@/db";
import { auditEvents, supportSessions } from "@/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

const validStatuses = [
  "waiting",
  "consented",
  "active",
  "ended",
  "declined",
  "expired",
] as const;

export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> },
) {
  const { code } = await context.params;
  const session = await db.query.supportSessions.findFirst({
    where: eq(supportSessions.code, code),
    with: {
      device: { with: { classroom: true } },
      events: { orderBy: (events, { desc }) => [desc(events.createdAt)], limit: 30 },
    },
  });

  if (!session) {
    return NextResponse.json({ error: "协助码不存在或已失效" }, { status: 404 });
  }

  return NextResponse.json({ session });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  const { code } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    status?: string;
    guestName?: string;
    consent?: boolean;
    screenShared?: boolean;
    actor?: string;
    auditAction?: string;
    auditMessage?: string;
    metadata?: Record<string, unknown>;
  };

  const existing = await db.query.supportSessions.findFirst({
    where: eq(supportSessions.code, code),
  });

  if (!existing) {
    return NextResponse.json({ error: "协助码不存在或已失效" }, { status: 404 });
  }

  const updates: Partial<typeof supportSessions.$inferInsert> = {};

  if (typeof body.guestName === "string") {
    updates.guestName = body.guestName.trim() || null;
  }
  if (typeof body.consent === "boolean") {
    updates.consent = body.consent;
    if (body.consent && !existing.consentAt) updates.consentAt = new Date();
    if (!body.consent) updates.status = "declined";
  }
  if (typeof body.screenShared === "boolean") {
    updates.screenShared = body.screenShared;
  }
  if (body.status && (validStatuses as readonly string[]).includes(body.status)) {
    const status = body.status as (typeof validStatuses)[number];
    updates.status = status;
    if (status === "consented" && !existing.consentAt) updates.consentAt = new Date();
    if (status === "active" && !existing.startedAt) updates.startedAt = new Date();
    if (["ended", "declined", "expired"].includes(status)) updates.endedAt = new Date();
  } else if (body.consent === true && existing.status === "waiting") {
    updates.status = "consented";
    if (!existing.consentAt) updates.consentAt = new Date();
  }

  // 仅有审计事件、没有可更新字段时，Drizzle 的 .set({}) 会抛 "No values to set"，
  // 导致 500 空响应（前端解析为 Unexpected end of JSON input）。此时直接复用现有会话。
  let session = existing;
  if (Object.keys(updates).length > 0) {
    const [updated] = await db
      .update(supportSessions)
      .set(updates)
      .where(eq(supportSessions.code, code))
      .returning();
    session = updated ?? existing;
  }

  if (body.auditAction) {
    await db.insert(auditEvents).values({
      sessionId: session.id,
      deviceId: session.deviceId,
      actor: body.actor?.trim() || "来访者",
      action: body.auditAction,
      message: body.auditMessage?.trim() || undefined,
      metadata: body.metadata ?? null,
    });
  }

  return NextResponse.json({ session });
}
