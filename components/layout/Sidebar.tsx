import Link from "next/link";
import { useRouter } from "next/router";
import type { UserRole } from "@prisma/client";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/utils/cn";

type NavItem = {
  href: string;
  label: string;
  roles?: UserRole[];
};

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/projects", label: "Projects" },
  { href: "/users", label: "Users", roles: ["ADMIN"] },
  { href: "/settings/test-library", label: "Test Library", roles: ["ADMIN"] },
  { href: "/settings/branding", label: "Branding", roles: ["ADMIN"] },
  { href: "/settings/billing", label: "Billing", roles: ["ADMIN"] },
];

function roleLabel(role: UserRole) {
  return role.replace(/_/g, " ");
}

export function Sidebar() {
  const { user, logout } = useAuth();
  const router = useRouter();

  const items = NAV_ITEMS.filter((item) => {
    if (!item.roles) return true;
    return user ? item.roles.includes(user.role) : false;
  });

  async function handleLogout() {
    await logout();
    void router.push("/login");
  }

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-primary-800 bg-primary text-white">
      <div className="border-b border-primary-800 px-5 py-5">
        <div className="flex items-center gap-2">
          {user?.company.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.company.logoUrl}
              alt=""
              className="h-8 w-auto max-w-[140px] rounded-sm bg-white/10 object-contain p-0.5"
            />
          ) : (
            <span className="inline-block h-3 w-3 rounded-sm bg-accent" aria-hidden />
          )}
          <span className="text-lg font-semibold tracking-tight">RoadTest Portal</span>
        </div>
        <p className="mt-1 truncate text-xs text-primary-200">
          {user?.company.name ?? "Material Testing & QC"}
        </p>
      </div>

      <nav className="flex-1 px-3 py-4" aria-label="Main navigation">
        <p className="px-2 text-xs uppercase tracking-wide text-primary-300">Navigation</p>
        <ul className="mt-3 space-y-1">
          {items.map((item) => {
            const active =
              item.href === "/dashboard"
                ? router.pathname === "/dashboard" || router.pathname === "/"
                : router.pathname === item.href || router.pathname.startsWith(`${item.href}/`);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className={cn(
                    "block rounded-md px-3 py-2 text-sm transition-colors",
                    active
                      ? "bg-primary-700 text-white"
                      : "text-primary-100 hover:bg-primary-800 hover:text-white"
                  )}
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-primary-800 px-4 py-4">
        {user && (
          <div className="mb-3 px-1">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs text-primary-300">{roleLabel(user.role)}</p>
          </div>
        )}
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="w-full rounded-md border border-primary-700 px-3 py-2 text-left text-sm text-primary-100 hover:bg-primary-800"
        >
          Log out
        </button>
      </div>
    </aside>
  );
}
