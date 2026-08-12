import type { NextApiRequest, NextApiResponse } from "next";
import { requireAuth, type SessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readAttachmentObject } from "@/lib/storage";

async function handler(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const company = await prisma.company.findFirst({
    where: { id: user.companyId },
    select: { logoStorageKey: true },
  });
  if (!company?.logoStorageKey) {
    return res.status(404).json({ ok: false, error: "No logo uploaded" });
  }

  // Tenant isolation: storage key must belong to this company
  if (!company.logoStorageKey.startsWith(`${user.companyId}/`)) {
    return res.status(403).json({ ok: false, error: "Forbidden" });
  }

  const buf = await readAttachmentObject(company.logoStorageKey);
  if (!buf) return res.status(404).json({ ok: false, error: "Logo missing from storage" });

  const lower = company.logoStorageKey.toLowerCase();
  const contentType = lower.endsWith(".png")
    ? "image/png"
    : lower.endsWith(".webp")
      ? "image/webp"
      : "image/jpeg";

  res.setHeader("Content-Type", contentType);
  res.setHeader("Content-Length", buf.length);
  res.setHeader("Cache-Control", "private, max-age=300");
  return res.status(200).send(buf);
}

export default requireAuth(handler);

export const config = {
  api: {
    responseLimit: false,
  },
};
