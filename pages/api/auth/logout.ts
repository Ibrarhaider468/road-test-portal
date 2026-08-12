import type { NextApiRequest, NextApiResponse } from "next";
import { clearAuthCookie, getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const user = await getSessionUser(req);
  if (user) {
    await prisma.auditLog.create({
      data: {
        companyId: user.companyId,
        userId: user.id,
        action: "USER_LOGOUT",
        entityType: "User",
        entityId: user.id,
        details: {},
      },
    });
  }

  clearAuthCookie(res);
  return res.status(200).json({ ok: true, data: { status: "logged_out" } });
}
