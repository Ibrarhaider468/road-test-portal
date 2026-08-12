import type { NextApiRequest, NextApiResponse } from "next";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  hashPassword,
  signAuthToken,
  setAuthCookie,
  publicSessionUser,
  type SessionUser,
} from "@/lib/auth";
import { seedCompanyTestCatalog } from "@/lib/seedCompanyCatalog";

type RegisterBody = {
  companyName?: string;
  name?: string;
  email?: string;
  password?: string;
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const { companyName, name, email, password } = (req.body || {}) as RegisterBody;

  if (!companyName?.trim() || !name?.trim() || !email?.trim() || !password) {
    return res.status(400).json({ ok: false, error: "All fields are required" });
  }

  if (password.length < 8) {
    return res.status(400).json({ ok: false, error: "Password must be at least 8 characters" });
  }

  const normalizedEmail = email.trim().toLowerCase();

  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });
  if (existing) {
    return res.status(409).json({ ok: false, error: "Email is already registered" });
  }

  const passwordHash = await hashPassword(password);

  const result = await prisma.$transaction(async (tx) => {
    const company = await tx.company.create({
      data: {
        name: companyName.trim(),
        subscriptionPlan: "STARTER",
      },
    });

    const user = await tx.user.create({
      data: {
        companyId: company.id,
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        role: UserRole.ADMIN,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        companyId: true,
        clientProjectId: true,
        company: {
          select: {
            id: true,
            name: true,
            logoUrl: true,
            brandPrimaryColor: true,
            subscriptionPlan: true,
          },
        },
      },
    });

    const catalogCount = await seedCompanyTestCatalog(tx, company.id);

    await tx.auditLog.create({
      data: {
        companyId: company.id,
        userId: user.id,
        action: "COMPANY_REGISTERED",
        entityType: "Company",
        entityId: company.id,
        details: { adminEmail: user.email, testTypesSeeded: catalogCount },
      },
    });

    return user;
  });

  const sessionUser: SessionUser = {
    id: result.id,
    email: result.email,
    name: result.name,
    role: result.role,
    companyId: result.companyId,
    clientProjectId: result.clientProjectId,
    company: result.company,
  };

  const token = signAuthToken({
    userId: sessionUser.id,
    email: sessionUser.email,
    companyId: sessionUser.companyId,
    role: sessionUser.role,
  });
  setAuthCookie(res, token);

  return res.status(201).json({ ok: true, data: { user: publicSessionUser(sessionUser) } });
}
