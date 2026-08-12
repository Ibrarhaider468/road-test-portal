import type { ReactNode } from "react";
import Head from "next/head";
import { useRouter } from "next/router";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { BrandTheme } from "./BrandTheme";
import { useAuth } from "@/contexts/AuthContext";

export function ClientLayout({
  children,
  title = "Client portal",
}: {
  children: ReactNode;
  title?: string;
}) {
  const { user, logout } = useAuth();
  const router = useRouter();

  async function handleLogout() {
    await logout();
    void router.push("/login");
  }

  return (
    <AuthGuard allowedRoles={["CLIENT_VIEWER"]}>
      <BrandTheme>
        <Head>
          <title>{title} · RoadTest Portal</title>
        </Head>
        <div className="min-h-screen bg-gradient-to-b from-primary-50 via-gray-50 to-gray-50">
          <header className="border-b border-primary-100 bg-white/90">
            <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                {user?.company.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.company.logoUrl}
                    alt=""
                    className="h-9 w-auto max-w-[120px] object-contain"
                  />
                ) : (
                  <span className="inline-block h-3 w-3 rounded-sm bg-accent" aria-hidden />
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-primary">
                    {user?.company.name ?? "Client portal"}
                  </p>
                  <p className="truncate text-xs text-gray-500">Read-only QC status</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span className="hidden text-xs text-gray-500 sm:inline">{user?.name}</span>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
                >
                  Log out
                </button>
              </div>
            </div>
          </header>
          <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">{children}</main>
        </div>
      </BrandTheme>
    </AuthGuard>
  );
}
