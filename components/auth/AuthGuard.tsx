import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/router";
import type { UserRole } from "@prisma/client";
import { useAuth } from "@/contexts/AuthContext";

type AuthGuardProps = {
  children: ReactNode;
  allowedRoles?: UserRole[];
};

export function AuthGuard({ children, allowedRoles }: AuthGuardProps) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      void router.replace(`/login?next=${encodeURIComponent(router.asPath)}`);
      return;
    }
    if (allowedRoles && !allowedRoles.includes(user.role)) {
      const dest = user.role === "CLIENT_VIEWER" ? "/client" : "/dashboard?error=forbidden";
      void router.replace(dest);
    }
  }, [user, loading, allowedRoles, router]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 text-sm text-gray-500">
        Checking session…
      </div>
    );
  }

  if (!user) return null;
  if (allowedRoles && !allowedRoles.includes(user.role)) return null;

  return <>{children}</>;
}
