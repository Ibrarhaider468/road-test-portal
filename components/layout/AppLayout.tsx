import type { ReactNode } from "react";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { BrandTheme } from "./BrandTheme";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import type { UserRole } from "@prisma/client";

const STAFF_ROLES: UserRole[] = [
  "ADMIN",
  "PROJECT_MANAGER",
  "SITE_ENGINEER",
  "LAB_TECHNICIAN",
];

type AppLayoutProps = {
  children: ReactNode;
  title?: string;
  allowedRoles?: UserRole[];
};

export function AppLayout({
  children,
  title = "Dashboard",
  allowedRoles = STAFF_ROLES,
}: AppLayoutProps) {
  return (
    <AuthGuard allowedRoles={allowedRoles}>
      <BrandTheme>
        <div className="flex min-h-screen bg-gray-50">
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <Topbar title={title} />
            <main className="flex-1 overflow-auto p-6">{children}</main>
          </div>
        </div>
      </BrandTheme>
    </AuthGuard>
  );
}
