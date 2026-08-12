/**
 * Phase 5 review workflow E2E.
 * Usage: npx tsx scripts/test-review-flow.ts [baseUrl]
 */
import { prisma } from "../lib/prisma";

const base = process.argv[2] || "http://localhost:3003";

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

async function api(jar: Jar, method: string, path: string, body?: unknown) {
  const res = await fetch(`${base}${path}`, {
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

async function login(email: string) {
  const jar: Jar = new Map();
  const r = await api(jar, "POST", "/api/auth/login", {
    email,
    password: "Password123!",
  });
  assert(`login ${email}`, r.status === 200, r.text);
  return jar;
}

async function main() {
  console.log(`Base: ${base}`);

  const techJar = await login("labtech@pakroad.demo");
  const engJar = await login("engineer@pakroad.demo");

  let r = await api(techJar, "GET", "/api/projects");
  assert("tech projects", r.status === 200 && r.json.data.projects.length > 0, r.text);
  const projectId = r.json.data.projects[0].id as string;

  r = await api(techJar, "GET", "/api/test-types");
  const slump = (r.json.data.testTypes as any[]).find(
    (t) => t.formulaConfig?.engineKey === "slump"
  );
  assert("slump type", !!slump);

  // 1) Technician submits
  r = await api(techJar, "POST", `/api/projects/${projectId}/test-results`, {
    testTypeId: slump.id,
    chainageFrom: "13+000",
    chainageTo: "13+020",
    lane: "LEFT",
    rawInputs: { slumpMm: 75 },
  });
  assert("tech submit", r.status === 201 && r.json.data.result.status === "PENDING_REVIEW", r.text);
  const firstId = r.json.data.result.id as string;

  // Technician cannot approve
  r = await api(techJar, "POST", `/api/test-results/${firstId}/approve`);
  assert("tech cannot approve", r.status === 403, r.text);

  // 2) Engineer rejects with reason
  r = await api(engJar, "POST", `/api/test-results/${firstId}/reject`, {
    reason: "Slump measurement looks inconsistent with site notes — please recheck.",
  });
  assert("engineer reject", r.status === 200 && r.json.data.result.status === "REJECTED", r.text);

  // 3) Technician sees reason
  r = await api(techJar, "GET", `/api/test-results/${firstId}`);
  assert(
    "tech sees rejection reason",
    r.status === 200 &&
      r.json.data.result.rejectionReason?.includes("recheck") &&
      r.json.data.result.status === "REJECTED",
    r.text
  );

  // Rejected record still exists (not deleted)
  const rejectedStillThere = await prisma.testResult.findUnique({ where: { id: firstId } });
  assert("rejected kept", !!rejectedStillThere && rejectedStillThere.status === "REJECTED");

  // 4) Resubmit corrected entry
  r = await api(techJar, "POST", `/api/projects/${projectId}/test-results`, {
    testTypeId: slump.id,
    chainageFrom: "13+000",
    chainageTo: "13+020",
    lane: "LEFT",
    rawInputs: { slumpMm: 80 },
    supersedesId: firstId,
  });
  assert(
    "resubmit",
    r.status === 201 &&
      r.json.data.result.status === "PENDING_REVIEW" &&
      r.json.data.result.supersedesId === firstId,
    r.text
  );
  const secondId = r.json.data.result.id as string;

  // 5) Approve resubmission
  r = await api(engJar, "POST", `/api/test-results/${secondId}/approve`);
  assert(
    "approve",
    r.status === 200 && r.json.data.result.status === "APPROVED" && r.json.data.result.locked === true,
    r.text
  );

  // 6) Locked against edit
  r = await api(engJar, "PUT", `/api/test-results/${secondId}`, {
    rawInputs: { slumpMm: 999 },
  });
  assert("locked put blocked", r.status === 409, r.text);

  // Cannot reject locked
  r = await api(engJar, "POST", `/api/test-results/${secondId}/reject`, {
    reason: "too late",
  });
  assert("locked reject blocked", r.status === 409, r.text);

  // Audit trail present
  r = await api(engJar, "GET", `/api/test-results/${secondId}`);
  const actions = (r.json.data.auditTrail as any[]).map((a) => a.action);
  assert("audit has create/resubmit", actions.includes("TEST_RESULT_RESUBMITTED"), actions.join(","));
  assert("audit has approve", actions.includes("TEST_RESULT_APPROVED"), actions.join(","));

  // Pending queue empty of these (approved/rejected filtered)
  r = await api(engJar, "GET", `/api/projects/${projectId}/test-results?status=PENDING_REVIEW`);
  assert(
    "queue excludes approved",
    r.status === 200 && !r.json.data.results.some((x: any) => x.id === secondId),
    r.text
  );

  // Cleanup test results created here
  await prisma.auditLog.deleteMany({
    where: { entityType: "TestResult", entityId: { in: [firstId, secondId] } },
  });
  await prisma.testResult.deleteMany({ where: { id: { in: [firstId, secondId] } } });

  console.log("\nALL REVIEW WORKFLOW CHECKS PASSED");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
