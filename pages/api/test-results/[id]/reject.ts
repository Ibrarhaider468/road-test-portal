import { requireStaff } from "@/lib/auth";
import { byCompany } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import { canReviewTests, isRecordLocked } from "@/lib/review";

export default requireStaff(async (req, res, user) => {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  if (!canReviewTests(user)) {
    return res.status(403).json({
      ok: false,
      error: "Only Site Engineers, Project Managers, or Admins can reject",
    });
  }

  const id = typeof req.query.id === "string" ? req.query.id : null;
  if (!id) return res.status(400).json({ ok: false, error: "id required" });

  const { reason } = (req.body || {}) as { reason?: string };
  const rejectionReason = reason?.trim() || "";
  if (!rejectionReason) {
    return res.status(400).json({ ok: false, error: "Rejection reason is required" });
  }

  const existing = await prisma.testResult.findFirst({
    where: byCompany(user, { id }),
    select: {
      id: true,
      status: true,
      locked: true,
      projectId: true,
    },
  });

  if (!existing) return res.status(404).json({ ok: false, error: "Test result not found" });

  if (isRecordLocked(existing.status, existing.locked)) {
    return res.status(409).json({ ok: false, error: "Record is locked and cannot be changed" });
  }

  if (existing.status !== "PENDING_REVIEW") {
    return res.status(409).json({
      ok: false,
      error: `Only PENDING_REVIEW results can be rejected (current: ${existing.status})`,
    });
  }

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.testResult.update({
      where: { id },
      data: {
        status: "REJECTED",
        rejectionReason,
        rejectedByUserId: user.id,
        rejectedAt: new Date(),
      },
      include: {
        rejectedBy: { select: { id: true, name: true, role: true } },
        enteredBy: { select: { id: true, name: true, role: true } },
        testType: { select: { id: true, name: true } },
      },
    });

    await tx.auditLog.create({
      data: {
        companyId: user.companyId,
        userId: user.id,
        action: "TEST_RESULT_REJECTED",
        entityType: "TestResult",
        entityId: id,
        details: {
          projectId: existing.projectId,
          reason: rejectionReason,
          rejectedBy: user.email,
        },
      },
    });

    return result;
  });

  return res.status(200).json({
    ok: true,
    data: {
      result: {
        id: updated.id,
        status: updated.status,
        rejectionReason: updated.rejectionReason,
        rejectedAt: updated.rejectedAt,
        rejectedBy: updated.rejectedBy,
      },
    },
  });
});
