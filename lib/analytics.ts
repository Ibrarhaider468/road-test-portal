import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chainageToMetres } from "@/utils/chainage";

export type PassFailCounts = {
  pass: number;
  fail: number;
  total: number;
  passRatePct: number | null;
};

export function summarizePassFail(pass: number, fail: number): PassFailCounts {
  const total = pass + fail;
  return {
    pass,
    fail,
    total,
    passRatePct: total === 0 ? null : Math.round((pass / total) * 1000) / 10,
  };
}

export function extractPassFail(calculatedOutputs: unknown): "PASS" | "FAIL" | null {
  if (!calculatedOutputs || typeof calculatedOutputs !== "object" || Array.isArray(calculatedOutputs)) {
    return null;
  }
  const value = (calculatedOutputs as Record<string, unknown>).enginePassFail;
  if (value === "PASS" || value === "FAIL") return value;
  return null;
}

type PfRow = { passFail: string | null; count: number };

async function countPassFail(whereSql: Prisma.Sql): Promise<PassFailCounts> {
  const rows = await prisma.$queryRaw<PfRow[]>`
    SELECT
      "calculatedOutputs"->>'enginePassFail' AS "passFail",
      COUNT(*)::int AS count
    FROM "test_results"
    WHERE ${whereSql}
      AND "calculatedOutputs" IS NOT NULL
      AND "calculatedOutputs"->>'enginePassFail' IN ('PASS', 'FAIL')
    GROUP BY 1
  `;
  let pass = 0;
  let fail = 0;
  for (const row of rows) {
    if (row.passFail === "PASS") pass = row.count;
    if (row.passFail === "FAIL") fail = row.count;
  }
  return summarizePassFail(pass, fail);
}

export async function companyPassFailCounts(companyId: string): Promise<PassFailCounts> {
  return countPassFail(Prisma.sql`"companyId" = ${companyId}`);
}

export async function projectPassFailCounts(
  companyId: string,
  projectId: string
): Promise<PassFailCounts> {
  return countPassFail(
    Prisma.sql`"companyId" = ${companyId} AND "projectId" = ${projectId}`
  );
}

/** Client portal: approved + locked results only. */
export async function projectApprovedPassFailCounts(
  companyId: string,
  projectId: string
): Promise<PassFailCounts> {
  return countPassFail(
    Prisma.sql`"companyId" = ${companyId} AND "projectId" = ${projectId} AND status = 'APPROVED' AND locked = true`
  );
}

export type ByTestTypeRow = {
  testTypeId: string;
  testTypeName: string;
  pass: number;
  fail: number;
};

export async function projectPassFailByTestType(
  companyId: string,
  projectId: string
): Promise<ByTestTypeRow[]> {
  const rows = await prisma.$queryRaw<
    Array<{ testTypeId: string; testTypeName: string; passFail: string; count: number }>
  >`
    SELECT
      tt.id AS "testTypeId",
      tt.name AS "testTypeName",
      tr."calculatedOutputs"->>'enginePassFail' AS "passFail",
      COUNT(*)::int AS count
    FROM "test_results" tr
    INNER JOIN "test_types" tt ON tt.id = tr."testTypeId"
    WHERE tr."companyId" = ${companyId}
      AND tr."projectId" = ${projectId}
      AND tr."calculatedOutputs" IS NOT NULL
      AND tr."calculatedOutputs"->>'enginePassFail' IN ('PASS', 'FAIL')
    GROUP BY tt.id, tt.name, 3
    ORDER BY tt.name ASC
  `;

  const map = new Map<string, ByTestTypeRow>();
  for (const row of rows) {
    const existing = map.get(row.testTypeId) ?? {
      testTypeId: row.testTypeId,
      testTypeName: row.testTypeName,
      pass: 0,
      fail: 0,
    };
    if (row.passFail === "PASS") existing.pass = row.count;
    if (row.passFail === "FAIL") existing.fail = row.count;
    map.set(row.testTypeId, existing);
  }
  return Array.from(map.values());
}

export type TrendPoint = {
  date: string;
  pass: number;
  fail: number;
};

export async function projectPassFailTrend(
  companyId: string,
  projectId: string,
  days = 90
): Promise<TrendPoint[]> {
  const since = new Date();
  since.setHours(0, 0, 0, 0);
  since.setDate(since.getDate() - (days - 1));

  const rows = await prisma.$queryRaw<
    Array<{ day: Date; passFail: string; count: number }>
  >`
    SELECT
      date_trunc('day', tr."enteredAt")::date AS day,
      tr."calculatedOutputs"->>'enginePassFail' AS "passFail",
      COUNT(*)::int AS count
    FROM "test_results" tr
    WHERE tr."companyId" = ${companyId}
      AND tr."projectId" = ${projectId}
      AND tr."enteredAt" >= ${since}
      AND tr."calculatedOutputs" IS NOT NULL
      AND tr."calculatedOutputs"->>'enginePassFail' IN ('PASS', 'FAIL')
    GROUP BY 1, 2
    ORDER BY 1 ASC
  `;

  const byDate = new Map<string, TrendPoint>();
  for (let i = 0; i < days; i++) {
    const d = new Date(since);
    d.setDate(since.getDate() + i);
    const key = d.toISOString().slice(0, 10);
    byDate.set(key, { date: key, pass: 0, fail: 0 });
  }

  for (const row of rows) {
    const key =
      row.day instanceof Date
        ? row.day.toISOString().slice(0, 10)
        : String(row.day).slice(0, 10);
    const point = byDate.get(key) ?? { date: key, pass: 0, fail: 0 };
    if (row.passFail === "PASS") point.pass = row.count;
    if (row.passFail === "FAIL") point.fail = row.count;
    byDate.set(key, point);
  }

  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export type ChainageMarker = {
  id: string;
  testTypeName: string;
  chainageFrom: string;
  chainageTo: string;
  lane: string;
  passFail: "PASS" | "FAIL";
  /** 0–100 position along project chainage range */
  positionPct: number;
};

export async function projectChainageMarkers(
  companyId: string,
  projectId: string,
  projectFrom: string,
  projectTo: string,
  approvedOnly = false
): Promise<ChainageMarker[]> {
  const start = chainageToMetres(projectFrom);
  const end = chainageToMetres(projectTo);
  const span = start !== null && end !== null && end > start ? end - start : null;

  const rows = await prisma.$queryRaw<
    Array<{
      id: string;
      testTypeName: string;
      chainageFrom: string;
      chainageTo: string;
      lane: string;
      passFail: string;
    }>
  >`
    SELECT
      tr.id,
      tt.name AS "testTypeName",
      tr."chainageFrom",
      tr."chainageTo",
      tr.lane::text AS lane,
      tr."calculatedOutputs"->>'enginePassFail' AS "passFail"
    FROM "test_results" tr
    INNER JOIN "test_types" tt ON tt.id = tr."testTypeId"
    WHERE tr."companyId" = ${companyId}
      AND tr."projectId" = ${projectId}
      AND tr."calculatedOutputs" IS NOT NULL
      AND tr."calculatedOutputs"->>'enginePassFail' IN ('PASS', 'FAIL')
      AND (${
        approvedOnly
          ? Prisma.sql`tr.status = 'APPROVED' AND tr.locked = true`
          : Prisma.sql`TRUE`
      })
    ORDER BY tr."enteredAt" ASC
  `;

  return rows.map((row) => {
    const mid =
      chainageToMetres(row.chainageFrom) !== null && chainageToMetres(row.chainageTo) !== null
        ? ((chainageToMetres(row.chainageFrom)! + chainageToMetres(row.chainageTo)!) / 2)
        : chainageToMetres(row.chainageFrom);
    let positionPct = 50;
    if (span !== null && start !== null && mid !== null) {
      positionPct = Math.max(0, Math.min(100, ((mid - start) / span) * 100));
    }
    return {
      id: row.id,
      testTypeName: row.testTypeName,
      chainageFrom: row.chainageFrom,
      chainageTo: row.chainageTo,
      lane: row.lane,
      passFail: row.passFail as "PASS" | "FAIL",
      positionPct,
    };
  });
}

export const DASHBOARD_ACTIVITY_ACTIONS = [
  "TEST_RESULT_CREATED",
  "TEST_RESULT_RESUBMITTED",
  "TEST_RESULT_APPROVED",
  "TEST_RESULT_REJECTED",
] as const;
