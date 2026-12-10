import DevicesClient, {
  type ClassroomDTO,
  type DeviceDTO,
} from "@/components/DevicesClient";
import { db } from "@/db";
import { ensureSeed } from "@/lib/seed";

export const dynamic = "force-dynamic";

export default async function DevicesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; classroom?: string; status?: string }>;
}) {
  const params = await searchParams;
  await ensureSeed();

  const [deviceRows, classroomRows] = await Promise.all([
    db.query.devices.findMany({
      with: { classroom: true },
      orderBy: (devices, { desc }) => [desc(devices.createdAt)],
    }),
    db.query.classrooms.findMany({
      orderBy: (classrooms, { asc }) => [asc(classrooms.name)],
    }),
  ]);

  const classrooms: ClassroomDTO[] = classroomRows.map((classroom) => ({
    id: classroom.id,
    name: classroom.name,
    campus: classroom.campus,
    roomNumber: classroom.roomNumber,
    subnet: classroom.subnet,
    adminName: classroom.adminName,
  }));

  const devices: DeviceDTO[] = deviceRows.map((device) => ({
    id: device.id,
    classroomId: device.classroomId,
    name: device.name,
    hostname: device.hostname,
    os: device.os,
    ipAddress: device.ipAddress,
    macAddress: device.macAddress,
    status: device.status,
    agentVersion: device.agentVersion,
    enrollmentCode: device.enrollmentCode,
    lastSeenAt: device.lastSeenAt ? device.lastSeenAt.toISOString() : null,
    notes: device.notes,
    classroom: device.classroom
      ? classrooms.find((item) => item.id === device.classroom?.id) ?? null
      : null,
  }));

  return (
    <DevicesClient
      initialDevices={devices}
      classrooms={classrooms}
      initialQuery={params.q ?? ""}
      initialClassroom={params.classroom ?? "all"}
      initialStatus={params.status ?? "all"}
    />
  );
}
