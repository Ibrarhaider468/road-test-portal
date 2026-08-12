/**
 * Payment provider abstraction.
 * Stripe is implemented now; JazzCash/EasyPaisa can plug in later via BillingProvider.
 */

import type { SubscriptionPlan } from "@prisma/client";

export type CheckoutSessionInput = {
  companyId: string;
  companyName: string;
  customerEmail: string;
  plan: "STARTER" | "PROFESSIONAL";
  stripeCustomerId?: string | null;
  successUrl: string;
  cancelUrl: string;
};

export type CheckoutSessionResult = {
  id: string;
  url: string;
};

export type PortalSessionInput = {
  stripeCustomerId: string;
  returnUrl: string;
};

export type NormalizedSubscriptionEvent = {
  type:
    | "checkout.session.completed"
    | "customer.subscription.updated"
    | "customer.subscription.deleted"
    | "invoice.payment_failed"
    | "unknown";
  companyId: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  plan: SubscriptionPlan | null;
  status: "ACTIVE" | "PAST_DUE" | "CANCELED" | "TRIALING" | "INCOMPLETE" | "UNPAID" | null;
  currentPeriodEnd: Date | null;
  rawType: string;
};

export interface PaymentProvider {
  readonly name: "stripe" | "mock" | "jazzcash" | "easypaisa";
  createCheckoutSession(input: CheckoutSessionInput): Promise<CheckoutSessionResult>;
  createPortalSession(input: PortalSessionInput): Promise<{ url: string }>;
  /**
   * Verify signature (real Stripe) or accept mock payload, then normalize.
   * `rawBody` is the request body string; `signature` is Stripe-Signature header.
   */
  parseWebhook(rawBody: string, signature: string | string[] | undefined): Promise<NormalizedSubscriptionEvent>;
}

export function isStripeMockMode(): boolean {
  const mode = (process.env.STRIPE_MODE || "").toLowerCase();
  if (mode === "mock" || mode === "test-mock") return true;
  const key = process.env.STRIPE_SECRET_KEY || "";
  // Placeholder / missing keys → mock (safe for local dev without a Stripe account)
  if (!key || key.includes("placeholder") || key === "sk_test_placeholder") return true;
  return false;
}
