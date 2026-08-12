import { prisma } from "@/lib/prisma";
import { PLAN_LIMITS } from "@/lib/plans";
import type { SubscriptionPlan } from "@prisma/client";

export type UsageSnapshot = {
  plan: SubscriptionPlan;
  planLabel: string;
  subscriptionStatus: string;
  billingProvider: string;
  projects: { used: number; limit: number | null };
  users: { used: number; limit: number | null };
  currentPeriodEnd: Date | null;
  stripeCustomerId: string | null;
};

export async function getCompanyUsage(companyId: string): Promise<UsageSnapshot | null> {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: {
      subscriptionPlan: true,
      subscriptionStatus: true,
      billingProvider: true,
      currentPeriodEnd: true,
      stripeCustomerId: true,
      _count: { select: { projects: true, users: true } },
    },
  });
  if (!company) return null;

  const limits = PLAN_LIMITS[company.subscriptionPlan];
  return {
    plan: company.subscriptionPlan,
    planLabel: limits.label,
    subscriptionStatus: company.subscriptionStatus,
    billingProvider: company.billingProvider,
    projects: { used: company._count.projects, limit: limits.maxProjects },
    users: { used: company._count.users, limit: limits.maxUsers },
    currentPeriodEnd: company.currentPeriodEnd,
    stripeCustomerId: company.stripeCustomerId,
  };
}

export async function assertCanCreateProject(
  companyId: string
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const usage = await getCompanyUsage(companyId);
  if (!usage) return { ok: false, error: "Company not found", status: 404 };
  const limit = usage.projects.limit;
  if (limit !== null && usage.projects.used >= limit) {
    return {
      ok: false,
      status: 403,
      error: `Your ${usage.planLabel} plan allows up to ${limit} projects. You currently have ${usage.projects.used}. Upgrade to Professional for unlimited projects.`,
    };
  }
  return { ok: true };
}

export async function assertCanCreateUser(
  companyId: string
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const usage = await getCompanyUsage(companyId);
  if (!usage) return { ok: false, error: "Company not found", status: 404 };
  const limit = usage.users.limit;
  if (limit !== null && usage.users.used >= limit) {
    return {
      ok: false,
      status: 403,
      error: `Your ${usage.planLabel} plan allows up to ${limit} users. You currently have ${usage.users.used}. Upgrade your plan to add more seats.`,
    };
  }
  return { ok: true };
}
