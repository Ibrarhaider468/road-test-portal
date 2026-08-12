import type { NextApiRequest, NextApiResponse } from "next";
import { requireStaff, type SessionUser } from "@/lib/auth";
import { byCompany } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import {
  companyPassFailCounts,
  DASHBOARD_ACTIVITY_ACTIONS,
} from "@/lib/analytics";

function startOfMonth(d = new Date()): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0);
}

async function handler(req: NextApiRequest, res: NextApiResponse, user: SessionUser) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const companyId = user.companyId;
  const monthStart = startOfMonth();

  const [activeProjects, testsThisMonth, passFail, recentLogs] = await Promise.all([
    prisma.project.count({
      where: byCompany(user, { status: "ACTIVE" }),
    }),
    prisma.testResult.count({
      where: byCompany(user, { enteredAt: { gte: monthStart } }),
    }),
    companyPassFailCounts(companyId),
    prisma.auditLog.findMany({
      where: byCompany(user, {
        action: { in: [...DASHBOARD_ACTIVITY_ACTIONS] },
      }),
      orderBy: { timestamp: "desc" },
      take: 10,
      include: {
        user: { select: { id: true, name: true, role: true } },
      },
    }),
  ]);

  // Enrich activity with entity labels without pulling full result payloads
  const resultIds = recentLogs
    .filter((l) => l.entityType === "TestResult")
    .map((l) => l.entityId);
  const results =
    resultIds.length === 0
      ? []
      : await prisma.testResult.findMany({
          where: byCompany(user, { id: { in: resultIds } }),
          select: {
            id: true,
            projectId: true,
            chainageFrom: true,
            chainageTo: true,
            lane: true,
            testType: { select: { name: true } },
            project: { select: { roadName: true } },
          },
        });
  const resultMap = new Map(results.map((r) => [r.id, r]));

  const recentActivity = recentLogs.map((log) => {
    const result = resultMap.get(log.entityId);
    return {
      id: log.id,
      action: log.action,
      entityType: log.entityType,
      entityId: log.entityId,
      timestamp: log.timestamp.toISOString(),
      user: log.user
        ? { id: log.user.id, name: log.user.name, role: log.user.role }
        : null,
      summary: result
        ? `${result.testType.name} · ${result.project.roadName} · ${result.chainageFrom}`
        : null,
      projectId: result?.projectId ?? null,
    };
  });

  return res.status(200).json({
    ok: true,
    data: {
      stats: {
        activeProjects,
        testsThisMonth,
        passFail,
      },
      recentActivity,
    },
  });
}

export default requireStaff(handler);
