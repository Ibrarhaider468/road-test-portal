import type { NextApiRequest, NextApiResponse } from "next";
import { requireStaff, type SessionUser } from "@/lib/auth";
import { byCompany } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import {
  generateSingleTestReportPdf,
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
  const testResultId =
    typeof req.query.testResultId === "string" ? req.query.testResultId : null;

  if (!projectId || !testResultId) {
    return res.status(400).json({ ok: false, error: "Project id and test result id are required" });
  }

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

  const result = await prisma.testResult.findFirst({
    where: byCompany(user, { id: testResultId, projectId }),
    include: {
      testType: { select: { name: true } },
      enteredBy: { select: { name: true, role: true } },
      approvedBy: { select: { name: true, role: true } },
    },
  });

  if (!result) return res.status(404).json({ ok: false, error: "Test result not found" });

  if (result.status !== "APPROVED" || !result.locked) {
    return res.status(403).json({
      ok: false,
      error: "Only APPROVED (locked) test results can be exported as an official report",
    });
  }

  const pdf = await generateSingleTestReportPdf({
    company,
    project: {
      roadName: project.roadName,
      contractorName: project.contractorName,
      chainageFrom: project.chainageFrom,
      chainageTo: project.chainageTo,
    },
    result: mapResult(result),
  });

  await prisma.auditLog.create({
    data: {
      companyId: user.companyId,
      userId: user.id,
      action: "TEST_REPORT_GENERATED",
      entityType: "TestResult",
      entityId: result.id,
      details: { projectId, reportType: "single" },
    },
  });

  const filename = `report-${result.testType.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${result.id.slice(0, 8)}.pdf`;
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
