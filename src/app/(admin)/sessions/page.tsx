import SessionsClient, {
  type SessionListItem,
  type SessionDeviceOption,
} from "@/components/SessionsClient";
import { db } from "@/db";
import { ensureSeed } from "@/lib/seed";

export const dynamic = "force-dynamic";

export default async function SessionsPage() {
  await ensureSeed();

  const [sessionRows, deviceRows] = await Promise.all([
    db.query.supportSessions.findMany({
      with: { device: { with: { classroom: true } } },
      orderBy: (sessions, { desc }) => [desc(sessions.createdAt)],
    }),
    db.query.devices.findMany({
      with: { classroom: true },
      orderBy: (devices, { asc }) => [asc(devices.name)],
    }),
  ]);

  const sessions: SessionListItem[] = sessionRows.map((session) => ({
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
    expiresAt: session.expiresAt ? session.expiresAt.toISOString() : null,
    device: session.device
      ? {
          id: session.device.id,
          name: session.device.name,
          ipAddress: session.device.ipAddress,
          classroom: session.device.classroom
            ? { name: session.device.classroom.name }
            : null,
        }
      : null,
  }));

  const devices: SessionDeviceOption[] = deviceRows.map((device) => ({
    id: device.id,
    name: device.name,
    classroomName: device.classroom?.name ?? null,
  }));

  return <SessionsClient initialSessions={sessions} devices={devices} />;
}
