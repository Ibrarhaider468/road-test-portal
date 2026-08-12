import type { SessionUser } from "@/lib/auth";

/**
 * HARD RULE — Multi-tenant isolation (RoadTest Portal):
 *
 * Every database query in every API route MUST filter by the logged-in user's companyId
 * so tenants never see or mutate each other's data.
 *
 * Use these helpers instead of raw where clauses whenever possible.
 */

/** Scope a where-clause to the current tenant. */
export function byCompany(user: SessionUser, extra: Record<string, unknown> = {}) {
  return { companyId: user.companyId, ...extra };
}

/** Assert an entity's companyId matches the session (defense in depth). */
export function assertSameCompany(user: SessionUser, companyId: string): boolean {
  return user.companyId === companyId;
}
