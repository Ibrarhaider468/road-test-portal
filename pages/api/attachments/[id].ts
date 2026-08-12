import type { NextApiRequest, NextApiResponse } from "next";
import { requireStaff, type SessionUser } from "@/lib/auth";
import { byCompany } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import { canDeleteAttachment } from "@/lib/attachments";
import { deleteAttachmentObject } from "@/lib/storage";

async function handler(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  if (req.method !== "DELETE") {
    res.setHeader("Allow", ["DELETE"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const id = typeof req.query.id === "string" ? req.query.id : null;
  if (!id) return res.status(400).json({ ok: false, error: "Attachment id required" });

  const attachment = await prisma.attachment.findFirst({
    where: byCompany(user, { id }),
    include: {
      testResult: {
        select: { id: true, locked: true, status: true },
      },
    },
  });
  if (!attachment) return res.status(404).json({ ok: false, error: "Attachment not found" });

  const gate = canDeleteAttachment(user, attachment, attachment.testResult);
  if (!gate.ok) return res.status(403).json({ ok: false, error: gate.error });

  if (attachment.storageKey) {
    try {
      await deleteAttachmentObject(attachment.storageKey);
    } catch (err) {
      console.error("Failed to delete storage object", err);
      // Continue — still remove DB row so UI stays consistent
    }
  }

  await prisma.attachment.delete({ where: { id: attachment.id } });

  await prisma.auditLog.create({
    data: {
      companyId: user.companyId,
      userId: user.id,
      action: "ATTACHMENT_DELETED",
      entityType: "Attachment",
      entityId: attachment.id,
      details: {
        testResultId: attachment.testResultId,
        fileName: attachment.fileName,
      },
    },
  });

  return res.status(200).json({ ok: true, data: { id: attachment.id } });
}

export default requireStaff(handler);
