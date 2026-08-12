import type { NextApiRequest, NextApiResponse } from "next";
import { Prisma, UserRole } from "@prisma/client";
import { requireStaff, type SessionUser } from "@/lib/auth";
import { byCompany } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import type { FormulaConfig } from "@/lib/calculationEngine";
import { listEngineKeys } from "@/lib/calculationEngine";

async function listTypes(_req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  const testTypes = await prisma.testType.findMany({
    where: byCompany(user),
    orderBy: [{ stage: "asc" }, { name: "asc" }],
  });
  return res.status(200).json({
    ok: true,
    data: { testTypes, engineKeys: listEngineKeys() },
  });
}

async function updateType(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  if (user.role !== UserRole.ADMIN) {
    return res.status(403).json({ ok: false, error: "Forbidden" });
  }

  const { id, formulaConfig, unit, secondaryUnit, isComposite, name } = (req.body || {}) as {
    id?: string;
    formulaConfig?: FormulaConfig;
    unit?: string | null;
    secondaryUnit?: string | null;
    isComposite?: boolean;
    name?: string;
  };

  if (!id) return res.status(400).json({ ok: false, error: "id is required" });

  const existing = await prisma.testType.findFirst({
    where: byCompany(user, { id }),
    select: { id: true },
  });
  if (!existing) return res.status(404).json({ ok: false, error: "Test type not found" });

  if (formulaConfig) {
    if (!formulaConfig.engineKey || !listEngineKeys().includes(formulaConfig.engineKey)) {
      return res.status(400).json({ ok: false, error: "Unknown or missing engineKey" });
    }
  }

  const updated = await prisma.testType.update({
    where: { id },
    data: {
      ...(name !== undefined ? { name: name.trim() } : {}),
      ...(unit !== undefined ? { unit } : {}),
      ...(secondaryUnit !== undefined ? { secondaryUnit } : {}),
      ...(isComposite !== undefined ? { isComposite } : {}),
      ...(formulaConfig !== undefined
        ? { formulaConfig: formulaConfig as unknown as Prisma.InputJsonValue }
        : {}),
    },
  });

  await prisma.auditLog.create({
    data: {
      companyId: user.companyId,
      userId: user.id,
      action: "TEST_TYPE_UPDATED",
      entityType: "TestType",
      entityId: id,
      details: {
        name: updated.name,
        engineKey: (updated.formulaConfig as FormulaConfig).engineKey,
      },
    },
  });

  return res.status(200).json({ ok: true, data: { testType: updated } });
}

export default requireStaff(async (req, res, user) => {
  if (req.method === "GET") return listTypes(req, res, user);
  if (req.method === "PUT") return updateType(req, res, user);
  res.setHeader("Allow", ["GET", "PUT"]);
  return res.status(405).json({ ok: false, error: "Method not allowed" });
});
