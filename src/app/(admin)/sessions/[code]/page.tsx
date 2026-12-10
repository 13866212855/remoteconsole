import AdminSession from "@/components/AdminSession";
import { db } from "@/db";
import { signalMessages, supportSessions } from "@/db/schema";
import { ensureSeed } from "@/lib/seed";
import type {
  AuditEventDTO,
  SessionDetailsDTO,
  SignalMessageDTO,
} from "@/lib/session-types";
import { asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function AdminSessionPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  await ensureSeed();

  const session = await db.query.supportSessions.findFirst({
    where: eq(supportSessions.code, code),
    with: {
      device: { with: { classroom: true } },
      events: {
        orderBy: (events, { desc }) => [desc(events.createdAt)],
        limit: 50,
      },
    },
  });

  if (!session) notFound();

  const signals = await db
    .select()
    .from(signalMessages)
    .where(eq(signalMessages.sessionId, session.id))
    .orderBy(asc(signalMessages.createdAt), asc(signalMessages.id))
    .limit(300);

  const initialSession: SessionDetailsDTO = {
    id: session.id,
    code: session.code,
    title: session.title,
    guestName: session.guestName,
    deviceId: session.deviceId,
    status: session.status,
    purpose: session.purpose,
    consent: session.consent,
    screenShared: session.screenShared,
    createdAt: session.createdAt.toISOString(),
    consentAt: session.consentAt ? session.consentAt.toISOString() : null,
    startedAt: session.startedAt ? session.startedAt.toISOString() : null,
    endedAt: session.endedAt ? session.endedAt.toISOString() : null,
    expiresAt: session.expiresAt ? session.expiresAt.toISOString() : null,
    device: session.device
      ? {
          id: session.device.id,
          name: session.device.name,
          ipAddress: session.device.ipAddress,
          os: session.device.os,
          classroom: session.device.classroom
            ? { id: session.device.classroom.id, name: session.device.classroom.name }
            : null,
        }
      : null,
    events: session.events.map(
      (event): AuditEventDTO => ({
        id: event.id,
        actor: event.actor,
        action: event.action,
        message: event.message,
        createdAt: event.createdAt.toISOString(),
      }),
    ),
  };

  const initialMessages: SignalMessageDTO[] = signals.map((message) => ({
    id: message.id,
    sessionId: message.sessionId,
    sender: message.sender,
    kind: message.kind,
    payload: message.payload as SignalMessageDTO["payload"],
    createdAt: message.createdAt.toISOString(),
  }));

  const initialEvents: AuditEventDTO[] = initialSession.events ?? [];

  return (
    <AdminSession
      code={code}
      initialSession={initialSession}
      initialMessages={initialMessages}
      initialEvents={initialEvents}
    />
  );
}
