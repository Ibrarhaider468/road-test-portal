import Link from "next/link";
import { useOfflineOptional } from "@/contexts/OfflineContext";
import { cn } from "@/utils/cn";

export function OfflineIndicator() {
  const offline = useOfflineOptional();
  if (!offline) return null;

  const { online, queueCount, syncing, lastMessage, syncNow } = offline;

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => void syncNow()}
        title={lastMessage || (online ? "Online" : "Offline")}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium",
          online
            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
            : "border-amber-300 bg-amber-50 text-amber-900"
        )}
      >
        <span
          className={cn("h-1.5 w-1.5 rounded-full", online ? "bg-emerald-600" : "bg-amber-500")}
          aria-hidden
        />
        {syncing ? "Syncing…" : online ? "Online" : "Offline"}
        {queueCount > 0 ? ` · ${queueCount} queued` : ""}
      </button>
      {queueCount > 0 && (
        <Link href="/offline-queue" className="text-xs text-primary hover:underline">
          View queue
        </Link>
      )}
    </div>
  );
}
