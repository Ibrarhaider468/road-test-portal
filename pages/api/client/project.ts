import type { NextApiRequest, NextApiResponse } from "next";
import { requireClientViewer, type SessionUser } from "@/lib/auth";
import { byCompany } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import {
  projectApprovedPassFailCounts,
  projectChainageMarkers,
} from "@/lib/analytics";
import { formatChainageRange } from "@/utils/chainage";

async function handler(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const projectId = user.clientProjectId!;

  const project = await prisma.project.findFirst({
    where: byCompany(user, { id: projectId }),
    select: {
      id: true,
      roadName: true,
      contractorName: true,
      chainageFrom: true,
      chainageTo: true,
      status: true,
    },
  });
  if (!project) {
    return res.status(404).json({ ok: false, error: "Scoped project not found" });
  }

  const [summary, chainageMarkers, approvedResults] = await Promise.all([
    projectApprovedPassFailCounts(user.companyId, projectId),
    projectChainageMarkers(
      user.companyId,
      projectId,
      project.chainageFrom,
      project.chainageTo,
      true
    ),
    prisma.testResult.findMany({
      where: byCompany(user, {
        projectId,
        status: "APPROVED",
        locked: true,
      }),
      orderBy: [{ approvedAt: "desc" }, { enteredAt: "desc" }],
      select: {
        id: true,
        chainageFrom: true,
        chainageTo: true,
        lane: true,
        approvedAt: true,
        calculatedOutputs: true,
        testType: { select: { name: true } },
      },
    }),
  ]);

  const reports = approvedResults.map((r) => {
    const outputs = (r.calculatedOutputs || {}) as Record<string, unknown>;
    const passFail =
      outputs.enginePassFail === "PASS" || outputs.enginePassFail === "FAIL"
        ? outputs.enginePassFail
        : null;
    return {
      id: r.id,
      testTypeName: r.testType.name,
      chainageFrom: r.chainageFrom,
      chainageTo: r.chainageTo,
      chainageLabel: formatChainageRange(r.chainageFrom, r.chainageTo),
      lane: r.lane,
      passFail,
      approvedAt: r.approvedAt,
      pdfUrl: `/api/client/reports/${r.id}`,
    };
  });

  return res.status(200).json({
    ok: true,
    data: {
      project: {
        id: project.id,
        roadName: project.roadName,
        contractorName: project.contractorName,
        chainageFrom: project.chainageFrom,
        chainageTo: project.chainageTo,
        chainageLabel: formatChainageRange(project.chainageFrom, project.chainageTo),
        status: project.status,
      },
      company: {
        name: user.company.name,
        logoUrl: user.company.logoUrl,
        brandPrimaryColor: user.company.brandPrimaryColor,
      },
      summary,
      chainageMarkers,
      reports,
    },
  });
}

export default requireClientViewer(handler);
