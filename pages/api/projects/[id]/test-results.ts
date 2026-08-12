import type { NextApiRequest, NextApiResponse } from "next";
import { Prisma, UserRole, type Lane, type TestResultStatus } from "@prisma/client";
import { requireStaff, type SessionUser } from "@/lib/auth";
import { byCompany } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import {
  mergeFormulaConfig,
  runCalculation,
  type FormulaConfig,
  type RawInputs,
} from "@/lib/calculationEngine";
import { isValidChainage, normalizeChainage } from "@/utils/chainage";

const LANES: Lane[] = ["LEFT", "RIGHT", "CENTER"];

function getProjectId(req: NextApiRequest): string | null {
  const id = req.query.id;
  return typeof id === "string" ? id : null;
}

async function assertProjectAccess(user: SessionUser, projectId: string) {
  return prisma.project.findFirst({
    where: byCompany(user, { id: projectId }),
    select: { id: true },
  });
}

async function listResults(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  const projectId = getProjectId(req);
  if (!projectId) return res.status(400).json({ ok: false, error: "Project id required" });

  const project = await assertProjectAccess(user, projectId);
  if (!project) return res.status(404).json({ ok: false, error: "Project not found" });

  const testTypeId = typeof req.query.testTypeId === "string" ? req.query.testTypeId : undefined;
  const status = typeof req.query.status === "string" ? (req.query.status as TestResultStatus) : undefined;
  const passFail =
    typeof req.query.passFail === "string" && ["PASS", "FAIL"].includes(req.query.passFail)
      ? req.query.passFail
      : undefined;

  const results = await prisma.testResult.findMany({
    where: byCompany(user, {
      projectId,
      ...(testTypeId ? { testTypeId } : {}),
      ...(status ? { status } : {}),
    }),
    include: {
      testType: { select: { id: true, name: true, stage: true, isComposite: true } },
      enteredBy: { select: { id: true, name: true, role: true } },
    },
    orderBy: { enteredAt: "desc" },
  });

  const filtered = passFail
    ? results.filter((r) => {
        const outputs = r.calculatedOutputs as { enginePassFail?: string } | null;
        return outputs?.enginePassFail === passFail;
      })
    : results;

  return res.status(200).json({
    ok: true,
    data: {
      results: filtered.map((r) => {
        const outputs = (r.calculatedOutputs || {}) as Record<string, unknown>;
        return {
          id: r.id,
          testTypeId: r.testTypeId,
          testTypeName: r.testType.name,
          testTypeStage: r.testType.stage,
          isComposite: r.testType.isComposite,
          chainageFrom: r.chainageFrom,
          chainageTo: r.chainageTo,
          lane: r.lane,
          status: r.status,
          locked: r.locked,
          passFail: (outputs.enginePassFail as string) || null,
          calculatedOutputs: r.calculatedOutputs,
          rawInputs: r.rawInputs,
          rejectionReason: r.rejectionReason,
          rejectedAt: r.rejectedAt,
          enteredAt: r.enteredAt,
          enteredBy: r.enteredBy,
          supersedesId: r.supersedesId,
        };
      }),
    },
  });
}

async function createResult(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  const allowed: UserRole[] = [
    UserRole.ADMIN,
    UserRole.PROJECT_MANAGER,
    UserRole.SITE_ENGINEER,
    UserRole.LAB_TECHNICIAN,
  ];
  if (!allowed.includes(user.role)) {
    return res.status(403).json({ ok: false, error: "Forbidden" });
  }

  const projectId = getProjectId(req);
  if (!projectId) return res.status(400).json({ ok: false, error: "Project id required" });

  const project = await assertProjectAccess(user, projectId);
  if (!project) return res.status(404).json({ ok: false, error: "Project not found" });

  const body = (req.body || {}) as {
    testTypeId?: string;
    chainageFrom?: string;
    chainageTo?: string;
    lane?: Lane;
    rawInputs?: RawInputs;
    thresholdOverrides?: FormulaConfig["thresholds"];
    supersedesId?: string;
  };

  if (!body.testTypeId || !body.chainageFrom || !body.chainageTo || !body.lane || !body.rawInputs) {
    return res.status(400).json({
      ok: false,
      error: "testTypeId, chainageFrom, chainageTo, lane, and rawInputs are required",
    });
  }

  if (!LANES.includes(body.lane)) {
    return res.status(400).json({ ok: false, error: "Invalid lane" });
  }

  if (!isValidChainage(body.chainageFrom) || !isValidChainage(body.chainageTo)) {
    return res.status(400).json({ ok: false, error: 'Chainage must look like "12+000"' });
  }

  const chainageFrom = normalizeChainage(body.chainageFrom)!;
  const chainageTo = normalizeChainage(body.chainageTo)!;

  let supersedesId: string | undefined;
  if (body.supersedesId) {
    const rejected = await prisma.testResult.findFirst({
      where: byCompany(user, {
        id: body.supersedesId,
        projectId,
        status: "REJECTED",
      }),
      select: { id: true, enteredByUserId: true, testTypeId: true, locked: true },
    });
    if (!rejected) {
      return res.status(400).json({
        ok: false,
        error: "supersedesId must reference a REJECTED result in this project",
      });
    }
    if (rejected.enteredByUserId !== user.id && user.role === UserRole.LAB_TECHNICIAN) {
      return res.status(403).json({
        ok: false,
        error: "Only the original technician can resubmit a rejected result",
      });
    }
    supersedesId = rejected.id;
    // Keep same test type as rejected entry unless explicitly different (prefer rejected's type)
    body.testTypeId = rejected.testTypeId;
  }

  const testType = await prisma.testType.findFirst({
    where: byCompany(user, { id: body.testTypeId }),
  });
  if (!testType) {
    return res.status(404).json({ ok: false, error: "Test type not found" });
  }

  const baseConfig = testType.formulaConfig as FormulaConfig;
  const config = mergeFormulaConfig(baseConfig, {
    thresholds: {
      ...baseConfig.thresholds,
      ...(body.thresholdOverrides || {}),
    },
  });

  let calculation;
  try {
    calculation = runCalculation(body.rawInputs, config);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Calculation failed";
    return res.status(400).json({ ok: false, error: message });
  }

  const calculatedOutputs = {
    ...calculation.calculatedOutputs,
    enginePassFail: calculation.status,
    engineMessages: calculation.messages,
    engineKey: config.engineKey,
  };

  const created = await prisma.$transaction(async (tx) => {
    const result = await tx.testResult.create({
      data: {
        companyId: user.companyId,
        projectId,
        testTypeId: testType.id,
        chainageFrom,
        chainageTo,
        lane: body.lane!,
        rawInputs: body.rawInputs! as Prisma.InputJsonValue,
        calculatedOutputs: calculatedOutputs as Prisma.InputJsonValue,
        status: "PENDING_REVIEW",
        locked: false,
        enteredByUserId: user.id,
        ...(supersedesId ? { supersedesId } : {}),
      },
      include: {
        testType: { select: { id: true, name: true, stage: true, isComposite: true } },
        enteredBy: { select: { id: true, name: true, role: true } },
      },
    });

    await tx.auditLog.create({
      data: {
        companyId: user.companyId,
        userId: user.id,
        action: supersedesId ? "TEST_RESULT_RESUBMITTED" : "TEST_RESULT_CREATED",
        entityType: "TestResult",
        entityId: result.id,
        details: {
          projectId,
          testTypeId: testType.id,
          passFail: calculation.status,
          chainageFrom,
          chainageTo,
          lane: body.lane,
          supersedesId: supersedesId ?? null,
        },
      },
    });

    return result;
  });

  return res.status(201).json({
    ok: true,
    data: {
      result: {
        id: created.id,
        status: created.status,
        locked: created.locked,
        passFail: calculation.status,
        calculatedOutputs,
        messages: calculation.messages,
        testTypeName: created.testType.name,
        chainageFrom: created.chainageFrom,
        chainageTo: created.chainageTo,
        lane: created.lane,
        enteredAt: created.enteredAt,
        supersedesId: created.supersedesId,
      },
    },
  });
}

export default requireStaff(async (req, res, user) => {
  if (req.method === "GET") return listResults(req, res, user);
  if (req.method === "POST") return createResult(req, res, user);
  res.setHeader("Allow", ["GET", "POST"]);
  return res.status(405).json({ ok: false, error: "Method not allowed" });
});
