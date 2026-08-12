import type { NextApiRequest, NextApiResponse } from "next";
import { requireRole, type SessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPaymentProvider } from "@/lib/payments/stripeProvider";
import { PLAN_LIMITS } from "@/lib/plans";

async function handler(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const plan = (req.body?.plan as string | undefined)?.toUpperCase();
  if (plan !== "STARTER" && plan !== "PROFESSIONAL") {
    return res.status(400).json({
      ok: false,
      error: "Only Starter and Professional support self-serve checkout. Use Contact Sales for Enterprise.",
    });
  }

  if (!PLAN_LIMITS[plan].selfServe) {
    return res.status(400).json({ ok: false, error: "This plan is not available for self-serve checkout" });
  }

  const company = await prisma.company.findUnique({
    where: { id: user.companyId },
    select: {
      id: true,
      name: true,
      stripeCustomerId: true,
      subscriptionPlan: true,
    },
  });
  if (!company) return res.status(404).json({ ok: false, error: "Company not found" });

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const provider = getPaymentProvider();

  try {
    const session = await provider.createCheckoutSession({
      companyId: company.id,
      companyName: company.name,
      customerEmail: user.email,
      plan,
      stripeCustomerId: company.stripeCustomerId,
      successUrl: `${appUrl}/settings/billing?checkout=success`,
      cancelUrl: `${appUrl}/settings/billing?checkout=cancel`,
    });

    await prisma.auditLog.create({
      data: {
        companyId: user.companyId,
        userId: user.id,
        action: "BILLING_CHECKOUT_STARTED",
        entityType: "Company",
        entityId: company.id,
        details: { plan, sessionId: session.id, provider: provider.name },
      },
    });

    return res.status(200).json({
      ok: true,
      data: {
        url: session.url,
        sessionId: session.id,
        mock: provider.name === "mock",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not start checkout";
    return res.status(502).json({ ok: false, error: message });
  }
}

export default requireRole(handler, ["ADMIN"]);
