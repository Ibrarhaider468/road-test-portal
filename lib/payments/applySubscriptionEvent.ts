import { prisma } from "@/lib/prisma";
import type { NormalizedSubscriptionEvent } from "@/lib/payments/types";
import type { SubscriptionPlan, SubscriptionStatus } from "@prisma/client";

/**
 * Apply a normalized payment-provider event to the Company record.
 * Provider-agnostic so JazzCash/EasyPaisa can reuse this later.
 */
export async function applySubscriptionEvent(
  event: NormalizedSubscriptionEvent,
  provider: "STRIPE" | "JAZZCASH" | "EASYPAISA" | "MANUAL" = "STRIPE"
) {
  if (event.type === "unknown") {
    return { ok: true as const, skipped: true as const, reason: `Unhandled event ${event.rawType}` };
  }

  const company =
    (event.companyId
      ? await prisma.company.findUnique({ where: { id: event.companyId } })
      : null) ||
    (event.stripeCustomerId
      ? await prisma.company.findFirst({ where: { stripeCustomerId: event.stripeCustomerId } })
      : null) ||
    (event.stripeSubscriptionId
      ? await prisma.company.findFirst({
          where: { stripeSubscriptionId: event.stripeSubscriptionId },
        })
      : null);

  if (!company) {
    return { ok: false as const, error: "No company matched this billing event" };
  }

  const data: {
    subscriptionPlan?: SubscriptionPlan;
    subscriptionStatus?: SubscriptionStatus;
    billingProvider?: "STRIPE" | "JAZZCASH" | "EASYPAISA" | "MANUAL";
    stripeCustomerId?: string;
    stripeSubscriptionId?: string | null;
    currentPeriodEnd?: Date | null;
  } = {
    billingProvider: provider,
  };

  if (event.stripeCustomerId) data.stripeCustomerId = event.stripeCustomerId;
  if (event.stripeSubscriptionId !== undefined) {
    data.stripeSubscriptionId = event.stripeSubscriptionId;
  }
  if (event.currentPeriodEnd) data.currentPeriodEnd = event.currentPeriodEnd;

  if (event.type === "checkout.session.completed") {
    if (event.plan) data.subscriptionPlan = event.plan;
    data.subscriptionStatus = "ACTIVE";
  } else if (event.type === "customer.subscription.updated") {
    if (event.plan) data.subscriptionPlan = event.plan;
    if (event.status) data.subscriptionStatus = event.status;
  } else if (event.type === "customer.subscription.deleted") {
    data.subscriptionStatus = "CANCELED";
    data.subscriptionPlan = "STARTER";
    data.stripeSubscriptionId = null;
  } else if (event.type === "invoice.payment_failed") {
    data.subscriptionStatus = "PAST_DUE";
  }

  const updated = await prisma.company.update({
    where: { id: company.id },
    data,
  });

  const actor =
    (await prisma.user.findFirst({
      where: { companyId: company.id, role: "ADMIN" },
      select: { id: true },
    })) ||
    (await prisma.user.findFirst({
      where: { companyId: company.id },
      select: { id: true },
    }));

  if (actor) {
    await prisma.auditLog.create({
      data: {
        companyId: company.id,
        userId: actor.id,
        action: "BILLING_SUBSCRIPTION_UPDATED",
        entityType: "Company",
        entityId: company.id,
        details: {
          eventType: event.rawType,
          plan: updated.subscriptionPlan,
          status: updated.subscriptionStatus,
          provider,
        },
      },
    });
  }

  return { ok: true as const, company: updated, skipped: false as const };
}
