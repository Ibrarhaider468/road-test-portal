import type { NextApiRequest, NextApiResponse } from "next";
import { requireRole, type SessionUser } from "@/lib/auth";
import { getCompanyUsage } from "@/lib/billingLimits";
import { PLAN_LIMITS } from "@/lib/plans";
import { isStripeMockMode } from "@/lib/payments/types";

async function handler(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const usage = await getCompanyUsage(user.companyId);
  if (!usage) return res.status(404).json({ ok: false, error: "Company not found" });

  return res.status(200).json({
    ok: true,
    data: {
      usage,
      plans: PLAN_LIMITS,
      stripeMockMode: isStripeMockMode(),
    },
  });
}

export default requireRole(handler, ["ADMIN"]);
