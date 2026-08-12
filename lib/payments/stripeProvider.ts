import type { SubscriptionPlan } from "@prisma/client";
import Stripe from "stripe";
import { planPriceIdEnv } from "@/lib/plans";
import {
  isStripeMockMode,
  type CheckoutSessionInput,
  type CheckoutSessionResult,
  type NormalizedSubscriptionEvent,
  type PaymentProvider,
  type PortalSessionInput,
} from "@/lib/payments/types";

/** In-memory mock sessions for STRIPE_MODE=mock (survive Next.js module duplication). */
type MockSession = { companyId: string; plan: "STARTER" | "PROFESSIONAL"; customerId: string };
const globalForMock = globalThis as typeof globalThis & {
  __roadtestMockSessions?: Map<string, MockSession>;
};
function mockSessions(): Map<string, MockSession> {
  if (!globalForMock.__roadtestMockSessions) {
    globalForMock.__roadtestMockSessions = new Map();
  }
  return globalForMock.__roadtestMockSessions;
}

function mapStripeStatus(
  status: string | null | undefined
): NormalizedSubscriptionEvent["status"] {
  switch (status) {
    case "active":
      return "ACTIVE";
    case "past_due":
      return "PAST_DUE";
    case "canceled":
      return "CANCELED";
    case "trialing":
      return "TRIALING";
    case "incomplete":
    case "incomplete_expired":
      return "INCOMPLETE";
    case "unpaid":
      return "UNPAID";
    default:
      return null;
  }
}

function planFromPriceId(priceId: string | null | undefined): SubscriptionPlan | null {
  if (!priceId) return null;
  const starter = process.env.STRIPE_PRICE_STARTER || "price_starter_placeholder";
  const pro = process.env.STRIPE_PRICE_PROFESSIONAL || "price_professional_placeholder";
  if (priceId === starter || priceId.includes("starter")) return "STARTER";
  if (priceId === pro || priceId.includes("professional")) return "PROFESSIONAL";
  return null;
}

function planFromMetadata(meta: Record<string, string> | null | undefined): SubscriptionPlan | null {
  const p = meta?.plan;
  if (p === "STARTER" || p === "PROFESSIONAL" || p === "ENTERPRISE") return p;
  return null;
}

export class MockStripeProvider implements PaymentProvider {
  readonly name = "mock" as const;

  async createCheckoutSession(input: CheckoutSessionInput): Promise<CheckoutSessionResult> {
    const id = `cs_mock_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const customerId = input.stripeCustomerId || `cus_mock_${input.companyId.slice(0, 8)}`;
    mockSessions().set(id, { companyId: input.companyId, plan: input.plan, customerId });
    const url = `${input.successUrl}${input.successUrl.includes("?") ? "&" : "?"}session_id=${id}&mock=1`;
    return { id, url };
  }

  async createPortalSession(input: PortalSessionInput): Promise<{ url: string }> {
    return {
      url: `${input.returnUrl}${input.returnUrl.includes("?") ? "&" : "?"}portal=mock&customer=${encodeURIComponent(input.stripeCustomerId)}`,
    };
  }

  async parseWebhook(
    rawBody: string,
    _signature: string | string[] | undefined
  ): Promise<NormalizedSubscriptionEvent> {
    const event = JSON.parse(rawBody) as {
      type: string;
      data?: { object?: Record<string, any> };
    };
    return normalizeStripeLikeEvent(event.type, event.data?.object || {});
  }
}

export class StripeProvider implements PaymentProvider {
  readonly name = "stripe" as const;

  private getStripe() {
    // Construct only when a live Stripe call is made (mock mode never reaches here).
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
    return new Stripe(key);
  }

  async createCheckoutSession(input: CheckoutSessionInput): Promise<CheckoutSessionResult> {
    const stripe = this.getStripe();
    const priceId = planPriceIdEnv(input.plan);
    if (!priceId || priceId.includes("placeholder")) {
      throw new Error(
        `Missing Stripe price id for ${input.plan}. Set STRIPE_PRICE_${input.plan} in the environment.`
      );
    }

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: input.stripeCustomerId || undefined,
      customer_email: input.stripeCustomerId ? undefined : input.customerEmail,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      client_reference_id: input.companyId,
      metadata: {
        companyId: input.companyId,
        plan: input.plan,
        companyName: input.companyName,
      },
      subscription_data: {
        metadata: {
          companyId: input.companyId,
          plan: input.plan,
        },
      },
    });

    if (!session.url) throw new Error("Stripe did not return a checkout URL");
    return { id: session.id, url: session.url };
  }

  async createPortalSession(input: PortalSessionInput): Promise<{ url: string }> {
    const stripe = this.getStripe();
    const session = await stripe.billingPortal.sessions.create({
      customer: input.stripeCustomerId,
      return_url: input.returnUrl,
    });
    return { url: session.url };
  }

  async parseWebhook(
    rawBody: string,
    signature: string | string[] | undefined
  ): Promise<NormalizedSubscriptionEvent> {
    const stripe = this.getStripe();
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret || secret.includes("placeholder")) {
      throw new Error("STRIPE_WEBHOOK_SECRET is not configured");
    }
    const sig = Array.isArray(signature) ? signature[0] : signature;
    if (!sig) throw new Error("Missing Stripe-Signature header");

    const event = stripe.webhooks.constructEvent(rawBody, sig, secret);
    return normalizeStripeLikeEvent(event.type, event.data.object as Record<string, any>);
  }
}

export function normalizeStripeLikeEvent(
  type: string,
  obj: Record<string, any>
): NormalizedSubscriptionEvent {
  const base: NormalizedSubscriptionEvent = {
    type: "unknown",
    companyId: null,
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    plan: null,
    status: null,
    currentPeriodEnd: null,
    rawType: type,
  };

  if (type === "checkout.session.completed") {
    const meta = (obj.metadata || {}) as Record<string, string>;
    return {
      ...base,
      type: "checkout.session.completed",
      companyId: (obj.client_reference_id as string) || meta.companyId || null,
      stripeCustomerId: (obj.customer as string) || null,
      stripeSubscriptionId: (obj.subscription as string) || null,
      plan: planFromMetadata(meta),
      status: "ACTIVE",
      currentPeriodEnd: null,
    };
  }

  if (type === "customer.subscription.updated" || type === "customer.subscription.deleted") {
    const meta = (obj.metadata || {}) as Record<string, string>;
    const item = obj.items?.data?.[0];
    const priceId = item?.price?.id as string | undefined;
    const periodEnd = obj.current_period_end
      ? new Date(Number(obj.current_period_end) * 1000)
      : null;
    return {
      ...base,
      type:
        type === "customer.subscription.deleted"
          ? "customer.subscription.deleted"
          : "customer.subscription.updated",
      companyId: meta.companyId || null,
      stripeCustomerId: (obj.customer as string) || null,
      stripeSubscriptionId: (obj.id as string) || null,
      plan: planFromMetadata(meta) || planFromPriceId(priceId),
      status:
        type === "customer.subscription.deleted" ? "CANCELED" : mapStripeStatus(obj.status),
      currentPeriodEnd: periodEnd,
    };
  }

  if (type === "invoice.payment_failed") {
    return {
      ...base,
      type: "invoice.payment_failed",
      companyId: null,
      stripeCustomerId: (obj.customer as string) || null,
      stripeSubscriptionId: (obj.subscription as string) || null,
      plan: null,
      status: "PAST_DUE",
      currentPeriodEnd: null,
    };
  }

  return base;
}

/** Build a mock Stripe checkout.session.completed event for tests. */
export function buildMockCheckoutCompletedEvent(params: {
  companyId: string;
  plan: "STARTER" | "PROFESSIONAL";
  customerId?: string;
  subscriptionId?: string;
}) {
  return {
    id: `evt_mock_${Date.now()}`,
    type: "checkout.session.completed",
    data: {
      object: {
        id: `cs_mock_${Date.now()}`,
        client_reference_id: params.companyId,
        customer: params.customerId || `cus_mock_${params.companyId.slice(0, 8)}`,
        subscription: params.subscriptionId || `sub_mock_${Date.now()}`,
        metadata: { companyId: params.companyId, plan: params.plan },
      },
    },
  };
}

export function getPaymentProvider(): PaymentProvider {
  if (isStripeMockMode()) return new MockStripeProvider();
  return new StripeProvider();
}

export function getMockSession(sessionId: string) {
  return mockSessions().get(sessionId);
}
