import type { NextApiRequest, NextApiResponse } from "next";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Contact Sales — stores Enterprise interest.
 * Email sending can be plugged in via notifyMeta / a future mailer service.
 */
async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const session = await getSessionUser(req);
  const { companyName, contactName, email, phone, message } = (req.body || {}) as {
    companyName?: string;
    contactName?: string;
    email?: string;
    phone?: string;
    message?: string;
  };

  if (!companyName?.trim() || !contactName?.trim() || !email?.trim() || !message?.trim()) {
    return res.status(400).json({
      ok: false,
      error: "companyName, contactName, email, and message are required",
    });
  }

  const inquiry = await prisma.salesInquiry.create({
    data: {
      companyId: session?.companyId ?? null,
      companyName: companyName.trim(),
      contactName: contactName.trim(),
      email: email.trim().toLowerCase(),
      phone: phone?.trim() || null,
      message: message.trim(),
      status: "pending",
      notifyMeta: {
        // Hook for future email provider (Resend/SendGrid/etc.)
        emailQueued: false,
        channel: "database_only",
      },
    },
  });

  if (session) {
    await prisma.auditLog.create({
      data: {
        companyId: session.companyId,
        userId: session.id,
        action: "BILLING_CONTACT_SALES",
        entityType: "SalesInquiry",
        entityId: inquiry.id,
        details: { email: inquiry.email },
      },
    });
  }

  // Future: await sendSalesEmail(inquiry)
  return res.status(201).json({
    ok: true,
    data: {
      inquiry: {
        id: inquiry.id,
        status: inquiry.status,
        createdAt: inquiry.createdAt,
      },
    },
  });
}

export default handler;
