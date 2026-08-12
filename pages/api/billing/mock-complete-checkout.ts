import type { NextApiRequest, NextApiResponse } from "next";
import { requireRole, type SessionUser } from "@/lib/auth";
import { isStripeMockMode } from "@/lib/payments/types";
import {
  buildMockCheckoutCompletedEvent,
  getMockSession,
  normalizeStripeLikeEvent,
} from "@/lib/payments/stripeProvider";
import { applySubscriptionEvent } from "@/lib/payments/applySubscriptionEvent";

/**
 * Local-only helper: when STRIPE_MODE=mock, completing the fake checkout URL
 * can finalize the plan without a real Stripe redirect.
 */
async function handler(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  if (!isStripeMockMode()) {
    return res.status(400).json({
      ok: false,
      error: "Mock checkout completion is only available in STRIPE_MODE=mock",
    });
  }

  const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId : "";
  const mock = sessionId ? getMockSession(sessionId) : null;

  const plan =
    mock?.plan ||
    (req.body?.plan === "PROFESSIONAL" ? "PROFESSIONAL" : "STARTER");
  const companyId = mock?.companyId || user.companyId;
  if (companyId !== user.companyId) {
    return res.status(403).json({ ok: false, error: "Session does not belong to your company" });
  }

  const event = buildMockCheckoutCompletedEvent({
    companyId,
    plan,
    customerId: mock?.customerId,
  });
  const normalized = normalizeStripeLikeEvent(event.type, event.data.object);
  const result = await applySubscriptionEvent(normalized, "STRIPE");
  if (!result.ok) return res.status(400).json({ ok: false, error: result.error });
  if ("skipped" in result && result.skipped) {
    return res.status(400).json({ ok: false, error: result.reason || "Unhandled billing event" });
  }
  if (!("company" in result) || !result.company) {
    return res.status(400).json({ ok: false, error: "Billing event did not update a company" });
  }

  return res.status(200).json({
    ok: true,
    data: {
      plan: result.company.subscriptionPlan,
      status: result.company.subscriptionStatus,
    },
  });
}

export default requireRole(handler, ["ADMIN"]);
