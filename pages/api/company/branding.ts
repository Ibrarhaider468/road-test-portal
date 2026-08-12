import type { NextApiRequest, NextApiResponse } from "next";
import { IncomingForm, type File as FormidableFile } from "formidable";
import fs from "fs/promises";
import { UserRole } from "@prisma/client";
import { requireRole, type SessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hexColorValid } from "@/lib/clientAccess";
import { isEnterprisePlan } from "@/lib/plans";
import {
  deleteAttachmentObject,
  readAttachmentObject,
  uploadBrandingLogoObject,
} from "@/lib/storage";

export const config = {
  api: {
    bodyParser: false,
    responseLimit: false,
  },
};

async function getCompany(user: SessionUser) {
  return prisma.company.findFirst({
    where: { id: user.companyId },
    select: {
      id: true,
      name: true,
      logoUrl: true,
      logoStorageKey: true,
      brandPrimaryColor: true,
      subscriptionPlan: true,
    },
  });
}

async function handleGet(_req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  const company = await getCompany(user);
  if (!company) return res.status(404).json({ ok: false, error: "Company not found" });

  return res.status(200).json({
    ok: true,
    data: {
      branding: {
        brandPrimaryColor: company.brandPrimaryColor,
        logoUrl: company.logoUrl,
        hasLogo: Boolean(company.logoStorageKey || company.logoUrl),
      },
      enterprise: isEnterprisePlan(company.subscriptionPlan),
      plan: company.subscriptionPlan,
    },
  });
}

function parseForm(
  req: NextApiRequest
): Promise<{ fields: Record<string, string>; file: FormidableFile | null }> {
  const form = new IncomingForm({
    maxFileSize: 2 * 1024 * 1024,
    multiples: false,
    keepExtensions: true,
  });
  return new Promise((resolve, reject) => {
    form.parse(req, (err, fields, files) => {
      if (err) {
        reject(err);
        return;
      }
      const flat: Record<string, string> = {};
      for (const [k, v] of Object.entries(fields)) {
        const val = Array.isArray(v) ? v[0] : v;
        if (typeof val === "string") flat[k] = val;
      }
      const raw = files.logo;
      const file = Array.isArray(raw) ? raw[0] : raw;
      resolve({ fields: flat, file: file ?? null });
    });
  });
}

async function handlePatch(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  const company = await getCompany(user);
  if (!company) return res.status(404).json({ ok: false, error: "Company not found" });

  if (!isEnterprisePlan(company.subscriptionPlan)) {
    return res.status(403).json({
      ok: false,
      error: "White-label branding requires the Enterprise plan",
      code: "ENTERPRISE_REQUIRED",
    });
  }

  let parsed: { fields: Record<string, string>; file: FormidableFile | null };
  try {
    parsed = await parseForm(req);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Upload parse failed";
    if (/maxFileSize|max file size|exceeded/i.test(message)) {
      return res.status(400).json({ ok: false, error: "Logo must be 2 MB or smaller" });
    }
    return res.status(400).json({ ok: false, error: message });
  }

  const updates: {
    brandPrimaryColor?: string | null;
    logoUrl?: string | null;
    logoStorageKey?: string | null;
  } = {};

  if ("brandPrimaryColor" in parsed.fields) {
    const raw = parsed.fields.brandPrimaryColor?.trim() || "";
    if (!raw) {
      updates.brandPrimaryColor = null;
    } else if (!hexColorValid(raw)) {
      return res.status(400).json({
        ok: false,
        error: "brandPrimaryColor must be a hex color like #0F2A47",
      });
    } else {
      updates.brandPrimaryColor = raw.toUpperCase();
    }
  }

  if (parsed.fields.clearLogo === "true" || parsed.fields.clearLogo === "1") {
    if (company.logoStorageKey) {
      await deleteAttachmentObject(company.logoStorageKey).catch(() => undefined);
    }
    updates.logoUrl = null;
    updates.logoStorageKey = null;
  } else if (parsed.file) {
    const tmpPath = parsed.file.filepath;
    const body = await fs.readFile(tmpPath);
    await fs.unlink(tmpPath).catch(() => undefined);
    try {
      const stored = await uploadBrandingLogoObject({
        companyId: user.companyId,
        fileName: parsed.file.originalFilename || "logo.png",
        mimeType: parsed.file.mimetype || "image/png",
        body,
      });
      if (company.logoStorageKey) {
        await deleteAttachmentObject(company.logoStorageKey).catch(() => undefined);
      }
      updates.logoStorageKey = stored.storageKey;
      updates.logoUrl = `/api/company/branding/logo`;
    } catch (err: unknown) {
      return res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "Logo upload failed",
      });
    }
  }

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ ok: false, error: "No branding changes provided" });
  }

  const updated = await prisma.company.update({
    where: { id: user.companyId },
    data: updates,
    select: {
      brandPrimaryColor: true,
      logoUrl: true,
      logoStorageKey: true,
      subscriptionPlan: true,
    },
  });

  await prisma.auditLog.create({
    data: {
      companyId: user.companyId,
      userId: user.id,
      action: "COMPANY_BRANDING_UPDATED",
      entityType: "Company",
      entityId: user.companyId,
      details: {
        brandPrimaryColor: updated.brandPrimaryColor,
        hasLogo: Boolean(updated.logoStorageKey),
      },
    },
  });

  return res.status(200).json({
    ok: true,
    data: {
      branding: {
        brandPrimaryColor: updated.brandPrimaryColor,
        logoUrl: updated.logoUrl,
        hasLogo: Boolean(updated.logoStorageKey || updated.logoUrl),
      },
      enterprise: true,
      plan: updated.subscriptionPlan,
    },
  });
}

export default requireRole(async (req, res, user) => {
  if (req.method === "GET") return handleGet(req, res, user);
  if (req.method === "PATCH" || req.method === "POST") return handlePatch(req, res, user);
  res.setHeader("Allow", ["GET", "PATCH", "POST"]);
  return res.status(405).json({ ok: false, error: "Method not allowed" });
}, [UserRole.ADMIN]);
