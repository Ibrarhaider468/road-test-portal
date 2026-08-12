import type { NextApiRequest, NextApiResponse } from "next";
import { IncomingForm, type File as FormidableFile } from "formidable";
import fs from "fs/promises";
import { requireStaff, type SessionUser } from "@/lib/auth";
import { byCompany } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import { canUploadAttachment, serializeAttachment } from "@/lib/attachments";
import { MAX_ATTACHMENT_BYTES, uploadAttachmentObject } from "@/lib/storage";

export const config = {
  api: {
    bodyParser: false,
    responseLimit: false,
  },
};

function getResultId(req: NextApiRequest): string | null {
  return typeof req.query.id === "string" ? req.query.id : null;
}

function parseMultipart(
  req: NextApiRequest
): Promise<{ files: FormidableFile[] }> {
  const form = new IncomingForm({
    maxFileSize: MAX_ATTACHMENT_BYTES,
    multiples: true,
    keepExtensions: true,
  });
  return new Promise((resolve, reject) => {
    form.parse(req, (err, _fields, files) => {
      if (err) {
        reject(err);
        return;
      }
      const list: FormidableFile[] = [];
      for (const value of Object.values(files)) {
        if (!value) continue;
        if (Array.isArray(value)) list.push(...value);
        else list.push(value);
      }
      resolve({ files: list });
    });
  });
}

async function handler(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const testResultId = getResultId(req);
  if (!testResultId) return res.status(400).json({ ok: false, error: "Test result id required" });

  const result = await prisma.testResult.findFirst({
    where: byCompany(user, { id: testResultId }),
    select: {
      id: true,
      projectId: true,
      companyId: true,
      locked: true,
      status: true,
      enteredByUserId: true,
    },
  });
  if (!result) return res.status(404).json({ ok: false, error: "Test result not found" });

  if (!canUploadAttachment(user, result)) {
    return res.status(403).json({
      ok: false,
      error: "Attachments cannot be added after the test result is approved or locked",
    });
  }

  let parsed: { files: FormidableFile[] };
  try {
    parsed = await parseMultipart(req);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Upload parse failed";
    if (/maxFileSize|max file size|exceeded/i.test(message)) {
      return res.status(400).json({ ok: false, error: "File exceeds the 10 MB limit" });
    }
    return res.status(400).json({ ok: false, error: message });
  }

  if (parsed.files.length === 0) {
    return res.status(400).json({ ok: false, error: "No file uploaded (use field name \"file\")" });
  }

  const created = [];
  for (const file of parsed.files) {
    const buf = await fs.readFile(file.filepath);
    try {
      let stored;
      try {
        stored = await uploadAttachmentObject({
          companyId: result.companyId,
          projectId: result.projectId,
          testResultId: result.id,
          fileName: file.originalFilename || "upload.bin",
          mimeType: file.mimetype || "application/octet-stream",
          body: buf,
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Upload failed";
        if (
          /10 MB|images|PDF|Empty file|allowed/i.test(message)
        ) {
          return res.status(400).json({ ok: false, error: message });
        }
        throw err;
      }

      const row = await prisma.attachment.create({
        data: {
          companyId: result.companyId,
          testResultId: result.id,
          fileUrl: stored.fileUrl,
          fileType: stored.fileType,
          fileName: stored.fileName,
          storageKey: stored.storageKey,
          fileSizeBytes: stored.fileSizeBytes,
          uploadedByUserId: user.id,
        },
        include: { uploadedBy: { select: { id: true, name: true } } },
      });

      await prisma.auditLog.create({
        data: {
          companyId: user.companyId,
          userId: user.id,
          action: "ATTACHMENT_UPLOADED",
          entityType: "Attachment",
          entityId: row.id,
          details: {
            testResultId: result.id,
            fileName: row.fileName,
            fileType: row.fileType,
            fileSizeBytes: row.fileSizeBytes,
          },
        },
      });

      created.push(serializeAttachment(row));
    } finally {
      await fs.unlink(file.filepath).catch(() => undefined);
    }
  }

  return res.status(201).json({
    ok: true,
    data: { attachments: created },
  });
}

export default requireStaff(handler);
