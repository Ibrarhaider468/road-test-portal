import type { NextApiRequest, NextApiResponse } from "next";
import { UserRole } from "@prisma/client";
import { requireRole, hashPassword, type SessionUser } from "@/lib/auth";
import { byCompany } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import { assertCanCreateUser } from "@/lib/billingLimits";

const ASSIGNABLE_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.PROJECT_MANAGER,
  UserRole.SITE_ENGINEER,
  UserRole.LAB_TECHNICIAN,
  UserRole.CLIENT_VIEWER,
];

async function listUsers(_req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  const users = await prisma.user.findMany({
    where: byCompany(user),
    orderBy: [{ role: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      clientProjectId: true,
      createdAt: true,
      clientProject: {
        select: { id: true, roadName: true },
      },
    },
  });

  return res.status(200).json({ ok: true, data: { users } });
}

async function createUser(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  const { name, email, password, role, clientProjectId } = (req.body || {}) as {
    name?: string;
    email?: string;
    password?: string;
    role?: UserRole;
    clientProjectId?: string | null;
  };

  if (!name?.trim() || !email?.trim() || !password || !role) {
    return res
      .status(400)
      .json({ ok: false, error: "name, email, password, and role are required" });
  }

  if (!ASSIGNABLE_ROLES.includes(role)) {
    return res.status(400).json({ ok: false, error: "Invalid role" });
  }

  if (password.length < 8) {
    return res.status(400).json({ ok: false, error: "Password must be at least 8 characters" });
  }

  let scopedProjectId: string | null = null;
  if (role === UserRole.CLIENT_VIEWER) {
    if (!clientProjectId?.trim()) {
      return res.status(400).json({
        ok: false,
        error: "clientProjectId is required for CLIENT_VIEWER",
      });
    }
    const project = await prisma.project.findFirst({
      where: byCompany(user, { id: clientProjectId.trim() }),
      select: { id: true },
    });
    if (!project) {
      return res.status(400).json({ ok: false, error: "clientProjectId must be a project in your company" });
    }
    scopedProjectId = project.id;
  }

  const limit = await assertCanCreateUser(user.companyId);
  if (!limit.ok) {
    return res.status(limit.status).json({ ok: false, error: limit.error, code: "PLAN_LIMIT_USERS" });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });
  if (existing) {
    return res.status(409).json({ ok: false, error: "Email is already in use" });
  }

  const passwordHash = await hashPassword(password);

  // HARD RULE: new users always belong to the admin's company — never trust client companyId
  const created = await prisma.user.create({
    data: {
      companyId: user.companyId,
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      role,
      clientProjectId: scopedProjectId,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      clientProjectId: true,
      createdAt: true,
      clientProject: { select: { id: true, roadName: true } },
    },
  });

  await prisma.auditLog.create({
    data: {
      companyId: user.companyId,
      userId: user.id,
      action: "USER_CREATED",
      entityType: "User",
      entityId: created.id,
      details: {
        email: created.email,
        role: created.role,
        clientProjectId: created.clientProjectId,
      },
    },
  });

  return res.status(201).json({ ok: true, data: { user: created } });
}

export default requireRole(
  async (req, res, user) => {
    if (req.method === "GET") {
      return listUsers(req, res, user);
    }
    if (req.method === "POST") {
      return createUser(req, res, user);
    }
    res.setHeader("Allow", ["GET", "POST"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  },
  [UserRole.ADMIN]
);
