import { Badge } from "@/components/ui";
import {
  deviceStatusLabels,
  jobStatusLabels,
  sessionStatusLabels,
} from "@/lib/labels";

export function DeviceStatusBadge({ status }: { status: string }) {
  const tone =
    status === "online" ? "green" : status === "maintenance" ? "amber" : "slate";
  return (
    <Badge tone={tone}>
      <span
        className={
          status === "online"
            ? "h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse-ring"
            : status === "maintenance"
              ? "h-1.5 w-1.5 rounded-full bg-amber-500"
              : "h-1.5 w-1.5 rounded-full bg-slate-400"
        }
      />
      {deviceStatusLabels[status] ?? status}
    </Badge>
  );
}

export function SessionStatusBadge({ status }: { status: string }) {
  const tone =
    status === "active"
      ? "green"
      : status === "consented"
        ? "blue"
        : status === "waiting"
          ? "amber"
          : status === "declined"
            ? "red"
            : "slate";
  return <Badge tone={tone}>{sessionStatusLabels[status] ?? status}</Badge>;
}

export function JobStatusBadge({ status }: { status: string }) {
  const tone =
    status === "completed"
      ? "green"
      : status === "running" || status === "dispatched"
        ? "blue"
        : status === "failed"
          ? "red"
          : status === "canceled"
            ? "slate"
            : "amber";
  return <Badge tone={tone}>{jobStatusLabels[status] ?? status}</Badge>;
}
