import DeployClient from "@/components/DeployClient";
import { db } from "@/db";
import { ensureSeed } from "@/lib/seed";

export const dynamic = "force-dynamic";

export default async function DeployPage() {
  await ensureSeed();
  const devices = await db.query.devices.findMany({
    columns: {
      id: true,
      name: true,
      enrollmentCode: true,
      ipAddress: true,
      status: true,
    },
    orderBy: (device, { asc }) => [asc(device.name)],
    limit: 30,
  });

  return <DeployClient devices={devices} />;
}
