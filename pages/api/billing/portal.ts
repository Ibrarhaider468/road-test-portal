import type { NextApiRequest, NextApiResponse } from "next";
import { requireRole, type SessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPaymentProvider } from "@/lib/payments/stripeProvider";

async function handler(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const company = await prisma.company.findUnique({
    where: { id: user.companyId },
    select: { stripeCustomerId: true, billingProvider: true },
  });
  if (!company?.stripeCustomerId) {
    return res.status(400).json({
      ok: false,
      error: "No Stripe customer on file yet. Start a checkout session first.",
    });
  }

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const provider = getPaymentProvider();

  try {
    const portal = await provider.createPortalSession({
      stripeCustomerId: company.stripeCustomerId,
      returnUrl: `${appUrl}/settings/billing`,
    });
    return res.status(200).json({
      ok: true,
      data: { url: portal.url, mock: provider.name === "mock" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not open billing portal";
    return res.status(502).json({ ok: false, error: message });
  }
}

export default requireRole(handler, ["ADMIN"]);
