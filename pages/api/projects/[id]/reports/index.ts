import type { NextApiRequest, NextApiResponse } from "next";
import { requireStaff, type SessionUser } from "@/lib/auth";
import { byCompany } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import {
  generateFullProjectReportPdf,
  type ReportTestResult,
} from "@/lib/pdfReports";
import { loadReportCompany } from "@/lib/branding";

function mapResult(r: {
  id: string;
  chainageFrom: string;
  chainageTo: string;
  lane: string;
  status: string;
  rawInputs: unknown;
  calculatedOutputs: unknown;
  enteredAt: Date;
  approvedAt: Date | null;
  testType: { name: string };
  enteredBy: { name: string; role: string };
  approvedBy: { name: string; role: string } | null;
}): ReportTestResult {
  const outputs = (r.calculatedOutputs || {}) as Record<string, unknown>;
  return {
    id: r.id,
    testTypeName: r.testType.name,
    chainageFrom: r.chainageFrom,
    chainageTo: r.chainageTo,
    lane: r.lane,
    status: r.status,
    passFail: (outputs.enginePassFail as string) || null,
    rawInputs: (r.rawInputs || {}) as Record<string, unknown>,
    calculatedOutputs: (r.calculatedOutputs || null) as Record<string, unknown> | null,
    enteredAt: r.enteredAt,
    approvedAt: r.approvedAt,
    enteredBy: r.enteredBy,
    approvedBy: r.approvedBy,
  };
}

async function handler(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const projectId = typeof req.query.id === "string" ? req.query.id : null;
  if (!projectId) return res.status(400).json({ ok: false, error: "Project id required" });

  const project = await prisma.project.findFirst({
    where: byCompany(user, { id: projectId }),
    select: {
      id: true,
      roadName: true,
      contractorName: true,
      chainageFrom: true,
      chainageTo: true,
    },
  });
  if (!project) return res.status(404).json({ ok: false, error: "Project not found" });

  const company = await loadReportCompany(user.companyId);
  if (!company) return res.status(404).json({ ok: false, error: "Company not found" });

  const results = await prisma.testResult.findMany({
    where: byCompany(user, {
      projectId,
      status: "APPROVED",
      locked: true,
    }),
    include: {
      testType: { select: { name: true } },
      enteredBy: { select: { name: true, role: true } },
      approvedBy: { select: { name: true, role: true } },
    },
    orderBy: [{ enteredAt: "asc" }],
  });

  const pdf = await generateFullProjectReportPdf({
    company,
    project: {
      roadName: project.roadName,
      contractorName: project.contractorName,
      chainageFrom: project.chainageFrom,
      chainageTo: project.chainageTo,
    },
    results: results.map(mapResult),
  });

  await prisma.auditLog.create({
    data: {
      companyId: user.companyId,
      userId: user.id,
      action: "PROJECT_FULL_REPORT_GENERATED",
      entityType: "Project",
      entityId: projectId,
      details: { approvedCount: results.length },
    },
  });

  const safeName = project.roadName.replace(/[^a-z0-9]+/gi, "-").toLowerCase().slice(0, 40);
  const filename = `full-report-${safeName}.pdf`;
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Content-Length", pdf.length);
  return res.status(200).send(pdf);
}

export default requireStaff(handler);

export const config = {
  api: {
    responseLimit: false,
  },
};
