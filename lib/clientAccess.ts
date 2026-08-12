import type { UserRole } from "@prisma/client";
import type { SessionUser } from "@/lib/auth";

export function isClientViewer(user: SessionUser): boolean {
  return user.role === "CLIENT_VIEWER";
}

export function isStaffRole(role: UserRole): boolean {
  return (
    role === "ADMIN" ||
    role === "PROJECT_MANAGER" ||
    role === "SITE_ENGINEER" ||
    role === "LAB_TECHNICIAN"
  );
}

/** Ensure a CLIENT_VIEWER is only asking about their scoped project. */
export function assertClientProjectAccess(
  user: SessionUser,
  projectId: string
): { ok: true } | { ok: false; error: string } {
  if (!isClientViewer(user)) return { ok: true };
  if (!user.clientProjectId || user.clientProjectId !== projectId) {
    return { ok: false, error: "You do not have access to this project" };
  }
  return { ok: true };
}

export function clientProjectIdOrThrow(user: SessionUser): string {
  if (!user.clientProjectId) {
    throw new Error("CLIENT_VIEWER missing clientProjectId");
  }
  return user.clientProjectId;
}

export function hexColorValid(input: string): boolean {
  return /^#([0-9a-fA-F]{6})$/.test(input.trim());
}
