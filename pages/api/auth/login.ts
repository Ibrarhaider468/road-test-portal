import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import {
  verifyPassword,
  signAuthToken,
  setAuthCookie,
  publicSessionUser,
  type SessionUser,
} from "@/lib/auth";

type LoginBody = {
  email?: string;
  password?: string;
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const { email, password } = (req.body || {}) as LoginBody;

  if (!email?.trim() || !password) {
    return res.status(400).json({ ok: false, error: "Email and password are required" });
  }

  const normalizedEmail = email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      companyId: true,
      clientProjectId: true,
      passwordHash: true,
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

  if (!user) {
    return res.status(401).json({ ok: false, error: "Invalid email or password" });
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    return res.status(401).json({ ok: false, error: "Invalid email or password" });
  }

  const sessionUser: SessionUser = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    companyId: user.companyId,
    clientProjectId: user.clientProjectId,
    company: user.company,
  };

  const token = signAuthToken({
    userId: sessionUser.id,
    email: sessionUser.email,
    companyId: sessionUser.companyId,
    role: sessionUser.role,
  });
  setAuthCookie(res, token);

  await prisma.auditLog.create({
    data: {
      companyId: sessionUser.companyId,
      userId: sessionUser.id,
      action: "USER_LOGIN",
      entityType: "User",
      entityId: sessionUser.id,
      details: { email: sessionUser.email },
    },
  });

  return res.status(200).json({ ok: true, data: { user: publicSessionUser(sessionUser) } });
}
