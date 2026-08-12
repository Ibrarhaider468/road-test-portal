/**
 * Phase 7 dashboard/analytics verification.
 * Usage: npx tsx scripts/test-analytics.ts [baseUrl]
 */
import { prisma } from "../lib/prisma";

const base = process.argv[2] || "http://localhost:3005";

type Jar = Map<string, string>;

function storeCookies(jar: Jar, res: Response) {
  const raw = res.headers.getSetCookie?.() ?? [];
  for (const c of raw) {
    const [pair] = c.split(";");
    const idx = pair.indexOf("=");
    if (idx > 0) jar.set(pair.slice(0, idx), pair.slice(idx + 1));
  }
}

function cookieHeader(jar: Jar) {
  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

async function api(jar: Jar, method: string, pathName: string, body?: unknown) {
  const res = await fetch(`${base}${pathName}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(jar.size ? { Cookie: cookieHeader(jar) } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  storeCookies(jar, res);
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* ignore */
  }
  return { status: res.status, json, text };
}

function assert(name: string, cond: boolean, detail = "") {
  if (!cond) {
    console.error(`FAIL: ${name} ${detail}`);
    throw new Error(name);
  }
  console.log(`PASS: ${name}`);
}

async function main() {
  const jar: Jar = new Map();

  let r = await api(jar, "POST", "/api/auth/login", {
    email: "admin@pakroad.demo",
    password: "Password123!",
  });
  assert("login pakroad", r.status === 200, r.text);

  r = await api(jar, "GET", "/api/dashboard");
  assert("dashboard status", r.status === 200, r.text);
  const stats = r.json.data.stats;
  assert("active projects >= 1", stats.activeProjects >= 1, JSON.stringify(stats));
  assert("passFail shape", typeof stats.passFail.pass === "number" && typeof stats.passFail.fail === "number");
  assert("tests this month number", typeof stats.testsThisMonth === "number");
  assert(
    "activity array",
    Array.isArray(r.json.data.recentActivity) && r.json.data.recentActivity.length <= 10
  );
  assert("has scored tests for charts", stats.passFail.total > 0, JSON.stringify(stats.passFail));
  console.log("  dashboard stats:", JSON.stringify(stats));
  console.log("  activity items:", r.json.data.recentActivity.length);

  r = await api(jar, "GET", "/api/projects");
  const projectId = r.json.data.projects[0].id as string;

  r = await api(jar, "GET", `/api/projects/${projectId}/analytics`);
  assert("analytics status", r.status === 200, r.text);
  const a = r.json.data;
  assert("byTestType non-empty", a.byTestType.length > 0, JSON.stringify(a.byTestType));
  assert("trend length 90", a.trend.length === 90, String(a.trend.length));
  assert("chainage markers", a.chainageMarkers.length > 0);
  assert("summary total > 0", a.summary.total > 0);
  console.log(
    "  analytics:",
    JSON.stringify({
      summary: a.summary,
      types: a.byTestType.length,
      markers: a.chainageMarkers.length,
    })
  );

  // Empty company: register ephemeral tenant
  const emptyJar: Jar = new Map();
  const email = `empty-${Date.now()}@analytics-test.local`;
  r = await api(emptyJar, "POST", "/api/auth/register", {
    companyName: `Empty Analytics Co ${Date.now()}`,
    name: "Empty Admin",
    email,
    password: "Password123!",
  });
  assert("register empty company", r.status === 201 || r.status === 200, r.text);

  r = await api(emptyJar, "GET", "/api/dashboard");
  assert("empty dashboard status", r.status === 200, r.text);
  const emptyStats = r.json.data.stats;
  assert("empty active projects 0", emptyStats.activeProjects === 0, JSON.stringify(emptyStats));
  assert("empty tests this month 0", emptyStats.testsThisMonth === 0);
  assert("empty passFail zero", emptyStats.passFail.total === 0 && emptyStats.passFail.passRatePct === null);
  assert("empty activity", r.json.data.recentActivity.length === 0);
  console.log("  empty company stats OK:", JSON.stringify(emptyStats));

  // Cleanup empty company
  const emptyUser = await prisma.user.findUnique({ where: { email } });
  if (emptyUser) {
    const cid = emptyUser.companyId;
    await prisma.auditLog.deleteMany({ where: { companyId: cid } });
    await prisma.user.deleteMany({ where: { companyId: cid } });
    await prisma.company.delete({ where: { id: cid } });
  }

  console.log("\nALL ANALYTICS CHECKS PASSED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
