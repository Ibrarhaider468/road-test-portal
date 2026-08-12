import type { ProjectStatus } from "@prisma/client";
import { cn } from "@/utils/cn";

const STATUS_STYLES: Record<ProjectStatus, string> = {
  PLANNING: "bg-gray-100 text-gray-700",
  ACTIVE: "bg-emerald-50 text-emerald-800",
  ON_HOLD: "bg-amber-50 text-amber-800",
  COMPLETED: "bg-primary-50 text-primary-700",
  ARCHIVED: "bg-gray-200 text-gray-600",
};

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  return (
    <span
      className={cn(
        "inline-flex rounded px-2 py-0.5 text-xs font-medium uppercase tracking-wide",
        STATUS_STYLES[status]
      )}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
}
