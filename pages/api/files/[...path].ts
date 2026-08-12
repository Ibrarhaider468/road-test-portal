import type { NextApiRequest, NextApiResponse } from "next";
import { requireStaff, type SessionUser } from "@/lib/auth";
import { byCompany } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import { readAttachmentObject } from "@/lib/storage";

async function handler(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const parts = req.query.path;
  const segments = Array.isArray(parts) ? parts : typeof parts === "string" ? [parts] : [];
  const storageKey = segments.map((s) => decodeURIComponent(s)).join("/");
  if (!storageKey) return res.status(400).json({ ok: false, error: "Path required" });

  // Tenant isolation: key must start with this companyId
  if (!storageKey.startsWith(`${user.companyId}/`)) {
    return res.status(403).json({ ok: false, error: "Forbidden" });
  }

  const attachment = await prisma.attachment.findFirst({
    where: byCompany(user, { storageKey }),
    select: { id: true, fileType: true, fileName: true, fileSizeBytes: true },
  });
  if (!attachment) return res.status(404).json({ ok: false, error: "File not found" });

  const buf = await readAttachmentObject(storageKey);
  if (!buf) return res.status(404).json({ ok: false, error: "File missing from storage" });

  res.setHeader("Content-Type", attachment.fileType || "application/octet-stream");
  res.setHeader("Content-Length", buf.length);
  res.setHeader(
    "Content-Disposition",
    `inline; filename="${attachment.fileName.replace(/"/g, "")}"`
  );
  res.setHeader("Cache-Control", "private, max-age=3600");
  return res.status(200).send(buf);
}

export default requireStaff(handler);

export const config = {
  api: {
    responseLimit: false,
  },
};
