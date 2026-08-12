import type { NextApiRequest, NextApiResponse } from "next";
import { requireStaff, type SessionUser } from "@/lib/auth";
import { byCompany } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import {
  ASSIGNABLE_PROJECT_ROLES,
  canEditProjects,
  serializeProject,
  validateProjectInput,
  type ProjectInput,
} from "@/lib/projects";
import { assertCanCreateProject } from "@/lib/billingLimits";

const projectInclude = {
  assignments: {
    include: {
      user: { select: { id: true, name: true, email: true, role: true } },
    },
    orderBy: { assignedAt: "asc" as const },
  },
  _count: { select: { testResults: true } },
};

async function resolveAssignees(user: SessionUser, assigneeIds: string[] | undefined) {
  if (!assigneeIds) return { ok: true as const, ids: [] as string[] };
  const unique = Array.from(new Set(assigneeIds));
  if (unique.length === 0) return { ok: true as const, ids: [] as string[] };

  const assignees = await prisma.user.findMany({
    where: byCompany(user, {
      id: { in: unique },
      role: { in: ASSIGNABLE_PROJECT_ROLES },
    }),
    select: { id: true },
  });

  if (assignees.length !== unique.length) {
    return {
      ok: false as const,
      error: "Assignees must be Site Engineers or Lab Technicians in your company",
    };
  }

  return { ok: true as const, ids: assignees.map((a) => a.id) };
}

async function listProjects(_req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  const projects = await prisma.project.findMany({
    where: byCompany(user),
    include: projectInclude,
    orderBy: { createdAt: "desc" },
  });

  return res.status(200).json({
    ok: true,
    data: { projects: projects.map(serializeProject) },
  });
}

async function createProject(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  if (!canEditProjects(user)) {
    return res.status(403).json({ ok: false, error: "Forbidden" });
  }

  const limit = await assertCanCreateProject(user.companyId);
  if (!limit.ok) {
    return res.status(limit.status).json({ ok: false, error: limit.error, code: "PLAN_LIMIT_PROJECTS" });
  }

  const body = (req.body || {}) as ProjectInput;
  const { errors, data } = validateProjectInput(body);
  if (!data) {
    return res.status(400).json({ ok: false, error: errors[0] || "Invalid input" });
  }

  const assignees = await resolveAssignees(user, data.assigneeIds);
  if (!assignees.ok) {
    return res.status(400).json({ ok: false, error: assignees.error });
  }

  const project = await prisma.$transaction(async (tx) => {
    const created = await tx.project.create({
      data: {
        companyId: user.companyId,
        roadName: data.roadName!,
        contractorName: data.contractorName!,
        chainageFrom: data.chainageFrom!,
        chainageTo: data.chainageTo!,
        status: data.status ?? "PLANNING",
      },
    });

    if (assignees.ids.length > 0) {
      await tx.projectAssignment.createMany({
        data: assignees.ids.map((userId) => ({
          companyId: user.companyId,
          projectId: created.id,
          userId,
        })),
      });
    }

    await tx.auditLog.create({
      data: {
        companyId: user.companyId,
        userId: user.id,
        action: "PROJECT_CREATED",
        entityType: "Project",
        entityId: created.id,
        details: {
          roadName: created.roadName,
          chainageFrom: created.chainageFrom,
          chainageTo: created.chainageTo,
          assigneeIds: assignees.ids,
        },
      },
    });

    return tx.project.findFirstOrThrow({
      where: byCompany(user, { id: created.id }),
      include: projectInclude,
    });
  });

  return res.status(201).json({ ok: true, data: { project: serializeProject(project) } });
}

export default requireStaff(async (req, res, user) => {
  if (req.method === "GET") return listProjects(req, res, user);
  if (req.method === "POST") return createProject(req, res, user);
  res.setHeader("Allow", ["GET", "POST"]);
  return res.status(405).json({ ok: false, error: "Method not allowed" });
});
