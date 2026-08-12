import type { SubscriptionPlan } from "@prisma/client";

export type PlanLimits = {
  maxProjects: number | null; // null = unlimited
  maxUsers: number | null;
  label: string;
  description: string;
  selfServe: boolean;
  features: string[];
};

export const PLAN_LIMITS: Record<SubscriptionPlan, PlanLimits> = {
  STARTER: {
    maxProjects: 2,
    maxUsers: 5,
    label: "Starter",
    description: "Small labs getting started with core QC workflows.",
    selfServe: true,
    features: ["Up to 2 projects", "Up to 5 users", "Core test types", "PDF reports"],
  },
  PROFESSIONAL: {
    maxProjects: null,
    maxUsers: 15,
    label: "Professional",
    description: "Growing labs with full library and approval workflow.",
    selfServe: true,
    features: [
      "Unlimited projects",
      "Up to 15 users",
      "Full test library",
      "Approval workflow",
      "PDF reports",
    ],
  },
  ENTERPRISE: {
    maxProjects: null,
    maxUsers: null,
    label: "Enterprise",
    description: "Custom limits, support, and local payment options.",
    selfServe: false,
    features: [
      "Custom project & user limits",
      "White-label branding (logo + brand color)",
      "Priority support",
      "SSO / custom contracts",
      "JazzCash / EasyPaisa (coming soon)",
    ],
  },
};

export function isEnterprisePlan(plan: SubscriptionPlan): boolean {
  return plan === "ENTERPRISE";
}

export function planPriceIdEnv(plan: "STARTER" | "PROFESSIONAL"): string | undefined {
  if (plan === "STARTER") return process.env.STRIPE_PRICE_STARTER || undefined;
  return process.env.STRIPE_PRICE_PROFESSIONAL || undefined;
}

export function formatLimit(n: number | null): string {
  return n === null ? "Unlimited" : String(n);
}
