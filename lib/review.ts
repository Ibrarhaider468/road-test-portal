import type { SessionUser } from "@/lib/auth";
import type { UserRole } from "@prisma/client";

export const REVIEWER_ROLES: UserRole[] = ["ADMIN", "PROJECT_MANAGER", "SITE_ENGINEER"];

export function canReviewTests(user: SessionUser): boolean {
  return REVIEWER_ROLES.includes(user.role);
}

export function isRecordLocked(status: string, locked?: boolean): boolean {
  return locked === true || status === "APPROVED";
}
