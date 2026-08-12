import { useAuth } from "@/contexts/AuthContext";
import { OfflineIndicator } from "@/components/offline/OfflineIndicator";

type TopbarProps = {
  title?: string;
};

export function Topbar({ title = "Dashboard" }: TopbarProps) {
  const { user } = useAuth();
  const initials = user?.name
    ? user.name
        .split(" ")
        .map((p) => p[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "RT";

  return (
    <header className="flex h-14 items-center justify-between border-b border-gray-200 bg-white px-6">
      <h1 className="text-base font-semibold text-primary">{title}</h1>
      <div className="flex items-center gap-3">
        <OfflineIndicator />
        <span className="hidden text-sm text-gray-500 sm:inline">
          {user?.company.name ?? "Pakistan · Road Materials QC"}
        </span>
        <div
          className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white"
          aria-hidden
        >
          {initials}
        </div>
      </div>
    </header>
  );
}
