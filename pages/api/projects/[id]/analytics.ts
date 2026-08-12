import type { NextApiRequest, NextApiResponse } from "next";
import { requireStaff, type SessionUser } from "@/lib/auth";
import { byCompany } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import {
  projectChainageMarkers,
  projectPassFailByTestType,
  projectPassFailCounts,
  projectPassFailTrend,
} from "@/lib/analytics";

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
      status: true,
    },
  });
  if (!project) return res.status(404).json({ ok: false, error: "Project not found" });

  const [summary, byTestType, trend, chainageMarkers] = await Promise.all([
    projectPassFailCounts(user.companyId, projectId),
    projectPassFailByTestType(user.companyId, projectId),
    projectPassFailTrend(user.companyId, projectId, 90),
    projectChainageMarkers(
      user.companyId,
      projectId,
      project.chainageFrom,
      project.chainageTo
    ),
  ]);

  return res.status(200).json({
    ok: true,
    data: {
      project,
      summary,
      byTestType,
      trend,
      chainageMarkers,
    },
  });
}

export default requireStaff(handler);
