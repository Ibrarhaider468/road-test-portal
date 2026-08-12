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

const projectInclude = {
  assignments: {
    include: {
      user: { select: { id: true, name: true, email: true, role: true } },
    },
    orderBy: { assignedAt: "asc" as const },
  },
  _count: { select: { testResults: true } },
};

async function resolveAssignees(user: SessionUser, assigneeIds: string[]) {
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

function getId(req: NextApiRequest): string | null {
  const id = req.query.id;
  return typeof id === "string" ? id : null;
}

async function getProject(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  const id = getId(req);
  if (!id) return res.status(400).json({ ok: false, error: "Project id required" });

  const project = await prisma.project.findFirst({
    where: byCompany(user, { id }),
    include: projectInclude,
  });

  if (!project) return res.status(404).json({ ok: false, error: "Project not found" });
  return res.status(200).json({ ok: true, data: { project: serializeProject(project) } });
}

async function updateProject(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  if (!canEditProjects(user)) {
    return res.status(403).json({ ok: false, error: "Forbidden" });
  }

  const id = getId(req);
  if (!id) return res.status(400).json({ ok: false, error: "Project id required" });

  const existing = await prisma.project.findFirst({
    where: byCompany(user, { id }),
    select: { id: true },
  });
  if (!existing) return res.status(404).json({ ok: false, error: "Project not found" });

  const body = (req.body || {}) as ProjectInput;
  const { errors, data } = validateProjectInput(body, { partial: true });
  if (!data) {
    return res.status(400).json({ ok: false, error: errors[0] || "Invalid input" });
  }

  let assigneeIds: string[] | undefined;
  if (Array.isArray(body.assigneeIds)) {
    const resolved = await resolveAssignees(user, body.assigneeIds);
    if (!resolved.ok) {
      return res.status(400).json({ ok: false, error: resolved.error });
    }
    assigneeIds = resolved.ids;
  }

  const project = await prisma.$transaction(async (tx) => {
    await tx.project.update({
      where: { id },
      data: {
        ...(data.roadName !== undefined ? { roadName: data.roadName } : {}),
        ...(data.contractorName !== undefined ? { contractorName: data.contractorName } : {}),
        ...(data.chainageFrom !== undefined ? { chainageFrom: data.chainageFrom } : {}),
        ...(data.chainageTo !== undefined ? { chainageTo: data.chainageTo } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
      },
    });

    if (assigneeIds) {
      await tx.projectAssignment.deleteMany({
        where: byCompany(user, { projectId: id }),
      });
      if (assigneeIds.length > 0) {
        await tx.projectAssignment.createMany({
          data: assigneeIds.map((userId) => ({
            companyId: user.companyId,
            projectId: id,
            userId,
          })),
        });
      }
    }

    await tx.auditLog.create({
      data: {
        companyId: user.companyId,
        userId: user.id,
        action: "PROJECT_UPDATED",
        entityType: "Project",
        entityId: id,
        details: { ...data, assigneeIds },
      },
    });

    return tx.project.findFirstOrThrow({
      where: byCompany(user, { id }),
      include: projectInclude,
    });
  });

  return res.status(200).json({ ok: true, data: { project: serializeProject(project) } });
}

async function deleteProject(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  if (!canEditProjects(user)) {
    return res.status(403).json({ ok: false, error: "Forbidden" });
  }

  const id = getId(req);
  if (!id) return res.status(400).json({ ok: false, error: "Project id required" });

  const existing = await prisma.project.findFirst({
    where: byCompany(user, { id }),
    select: { id: true, roadName: true },
  });
  if (!existing) return res.status(404).json({ ok: false, error: "Project not found" });

  await prisma.$transaction(async (tx) => {
    await tx.project.delete({ where: { id } });
    await tx.auditLog.create({
      data: {
        companyId: user.companyId,
        userId: user.id,
        action: "PROJECT_DELETED",
        entityType: "Project",
        entityId: id,
        details: { roadName: existing.roadName },
      },
    });
  });

  return res.status(200).json({ ok: true, data: { deleted: true } });
}

export default requireStaff(async (req, res, user) => {
  if (req.method === "GET") return getProject(req, res, user);
  if (req.method === "PUT") return updateProject(req, res, user);
  if (req.method === "DELETE") return deleteProject(req, res, user);
  res.setHeader("Allow", ["GET", "PUT", "DELETE"]);
  return res.status(405).json({ ok: false, error: "Method not allowed" });
});
