import type { NextApiRequest, NextApiResponse } from "next";
import { requireStaff, type SessionUser } from "@/lib/auth";
import { byCompany } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import { isRecordLocked } from "@/lib/review";
import { serializeAttachment } from "@/lib/attachments";

function getId(req: NextApiRequest): string | null {
  const id = req.query.id;
  return typeof id === "string" ? id : null;
}

async function loadResult(user: SessionUser, id: string) {
  return prisma.testResult.findFirst({
    where: byCompany(user, { id }),
    include: {
      testType: {
        select: { id: true, name: true, stage: true, isComposite: true, formulaConfig: true },
      },
      enteredBy: { select: { id: true, name: true, email: true, role: true } },
      approvedBy: { select: { id: true, name: true, email: true, role: true } },
      rejectedBy: { select: { id: true, name: true, email: true, role: true } },
      attachments: {
        include: { uploadedBy: { select: { id: true, name: true } } },
        orderBy: { uploadedAt: "asc" },
      },
      supersedes: {
        select: {
          id: true,
          status: true,
          rejectionReason: true,
          rejectedAt: true,
          enteredAt: true,
        },
      },
      resubmittedAs: {
        select: { id: true, status: true, enteredAt: true, locked: true },
        orderBy: { enteredAt: "asc" },
      },
    },
  });
}

async function getDetail(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  const id = getId(req);
  if (!id) return res.status(400).json({ ok: false, error: "id required" });

  const result = await loadResult(user, id);
  if (!result) return res.status(404).json({ ok: false, error: "Test result not found" });

  const relatedIds = [
    id,
    ...(result.supersedesId ? [result.supersedesId] : []),
    ...result.resubmittedAs.map((r) => r.id),
  ];

  const auditLogs = await prisma.auditLog.findMany({
    where: {
      companyId: user.companyId,
      entityType: "TestResult",
      entityId: { in: relatedIds },
    },
    include: { user: { select: { id: true, name: true, role: true } } },
    orderBy: { timestamp: "asc" },
  });

  const outputs = (result.calculatedOutputs || {}) as Record<string, unknown>;

  return res.status(200).json({
    ok: true,
    data: {
      result: {
        id: result.id,
        projectId: result.projectId,
        testTypeId: result.testTypeId,
        testType: result.testType,
        chainageFrom: result.chainageFrom,
        chainageTo: result.chainageTo,
        lane: result.lane,
        status: result.status,
        locked: result.locked || isRecordLocked(result.status, result.locked),
        rawInputs: result.rawInputs,
        calculatedOutputs: result.calculatedOutputs,
        passFail: (outputs.enginePassFail as string) || null,
        rejectionReason: result.rejectionReason,
        enteredAt: result.enteredAt,
        approvedAt: result.approvedAt,
        rejectedAt: result.rejectedAt,
        enteredBy: result.enteredBy,
        approvedBy: result.approvedBy,
        rejectedBy: result.rejectedBy,
        supersedesId: result.supersedesId,
        supersedes: result.supersedes,
        resubmittedAs: result.resubmittedAs,
        attachments: result.attachments.map(serializeAttachment),
      },
      auditTrail: auditLogs.map((log) => ({
        id: log.id,
        action: log.action,
        entityId: log.entityId,
        timestamp: log.timestamp,
        details: log.details,
        user: log.user,
      })),
    },
  });
}

async function rejectMutation(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  const id = getId(req);
  if (!id) return res.status(400).json({ ok: false, error: "id required" });

  const existing = await prisma.testResult.findFirst({
    where: byCompany(user, { id }),
    select: { id: true, status: true, locked: true },
  });
  if (!existing) return res.status(404).json({ ok: false, error: "Test result not found" });

  if (isRecordLocked(existing.status, existing.locked)) {
    return res.status(409).json({
      ok: false,
      error: "This record is locked after approval and cannot be edited",
    });
  }

  return res.status(405).json({
    ok: false,
    error:
      "In-place edits are not supported. Rejected results must be corrected via a new resubmission.",
  });
}

export default requireStaff(async (req, res, user) => {
  if (req.method === "GET") return getDetail(req, res, user);
  if (req.method === "PUT" || req.method === "PATCH") return rejectMutation(req, res, user);
  res.setHeader("Allow", ["GET", "PUT"]);
  return res.status(405).json({ ok: false, error: "Method not allowed" });
});
