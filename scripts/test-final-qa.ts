/**
 * Final production-pilot QA gate — full journey, tenant isolation, RBAC, errors.
 * Usage: npx tsx scripts/test-final-qa.ts [baseUrl]
 */
import { writeFileSync, unlinkSync, mkdtempSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { prisma } from "../lib/prisma";

const base = process.argv[2] || "http://localhost:3005";
const password = "Password123!";

type Jar = Map<string, string>;

let passed = 0;
let failed = 0;
const failures: string[] = [];

function storeCookies(jar: Jar, res: Response) {
  const raw = res.headers.getSetCookie?.() ?? [];
  for (const c of raw) {
    const [pair] = c.split(";");
    const idx = pair.indexOf("=");
    if (idx > 0) jar.set(pair.slice(0, idx), pair.slice(idx + 1));
  }
  const single = res.headers.get("set-cookie");
  if (single && raw.length === 0) {
    const [pair] = single.split(";");
    const idx = pair.indexOf("=");
    if (idx > 0) jar.set(pair.slice(0, idx), pair.slice(idx + 1));
  }
}

function cookieHeader(jar: Jar) {
  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

async function api(
  jar: Jar,
  method: string,
  pathName: string,
  body?: unknown
): Promise<{ status: number; json: any; text: string; headers: Headers }> {
  const res = await fetch(`${base}${pathName}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(jar.size ? { Cookie: cookieHeader(jar) } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  storeCookies(jar, res);
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* pdf/html */
  }
  return { status: res.status, json, text, headers: res.headers };
}

function assert(name: string, cond: boolean, detail = "") {
  if (!cond) {
    failed += 1;
    failures.push(`${name} ${detail}`.trim());
    console.error(`FAIL: ${name} ${detail}`);
    throw new Error(`Assertion failed: ${name}`);
  }
  passed += 1;
  console.log(`PASS: ${name}`);
}

function assertSoft(name: string, cond: boolean, detail = "") {
  if (!cond) {
    failed += 1;
    failures.push(`${name} ${detail}`.trim());
    console.error(`FAIL: ${name} ${detail}`);
    return false;
  }
  passed += 1;
  console.log(`PASS: ${name}`);
  return true;
}

function assertNoStack(name: string, json: any, text: string) {
  const blob = `${JSON.stringify(json) || ""}${text}`.toLowerCase();
  assert(
    name,
    !blob.includes("at object.") &&
      !blob.includes("prismaClient") &&
      !blob.includes("node_modules") &&
      !blob.includes("stack trace"),
    text.slice(0, 200)
  );
}

async function login(email: string): Promise<Jar> {
  const jar: Jar = new Map();
  const r = await api(jar, "POST", "/api/auth/login", { email, password });
  assert(`login ${email}`, r.status === 200, r.text);
  return jar;
}

async function uploadAttachment(jar: Jar, resultId: string) {
  const dir = mkdtempSync(path.join(tmpdir(), "rtp-"));
  const filePath = path.join(dir, "lab-note.png");
  // Minimal 1x1 PNG
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64"
  );
  writeFileSync(filePath, png);

  const form = new FormData();
  const blob = new Blob([png], { type: "image/png" });
  form.append("file", blob, "lab-note.png");

  const res = await fetch(`${base}/api/test-results/${resultId}/attachments`, {
    method: "POST",
    headers: jar.size ? { Cookie: cookieHeader(jar) } : {},
    body: form,
  });
  storeCookies(jar, res);
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* */
  }
  try {
    unlinkSync(filePath);
  } catch {
    /* */
  }
  return { status: res.status, json, text };
}

async function sectionJourney(stamp: string) {
  console.log("\n=== 1) Full user journey ===");
  const adminEmail = `admin.${stamp}@finalqa.demo`;
  const jar: Jar = new Map();

  let r = await api(jar, "POST", "/api/auth/register", {
    companyName: `Final QA Labs ${stamp}`,
    name: "QA Admin",
    email: adminEmail,
    password,
  });
  assert("register company", r.status === 201, r.text);
  const companyId = r.json.data.user.companyId as string;

  const roles = [
    { email: `pm.${stamp}@finalqa.demo`, name: "QA PM", role: "PROJECT_MANAGER" },
    { email: `eng.${stamp}@finalqa.demo`, name: "QA Engineer", role: "SITE_ENGINEER" },
    { email: `tech.${stamp}@finalqa.demo`, name: "QA Tech", role: "LAB_TECHNICIAN" },
  ] as const;

  for (const u of roles) {
    r = await api(jar, "POST", "/api/users", {
      name: u.name,
      email: u.email,
      password,
      role: u.role,
    });
    assert(`invite ${u.role}`, r.status === 201, r.text);
  }

  r = await api(jar, "POST", "/api/projects", {
    roadName: `QA Road ${stamp}`,
    contractorName: "QA Contractor",
    chainageFrom: "0+000",
    chainageTo: "5+000",
    status: "ACTIVE",
  });
  assert("create project", r.status === 201, r.text);
  const projectId = r.json.data.project.id as string;

  r = await api(jar, "GET", "/api/test-types");
  assert("list test types", r.status === 200, r.text);
  const types = r.json.data.testTypes as any[];
  const slump = types.find((t) => t.formulaConfig?.engineKey === "slump");
  const fieldDensity = types.find(
    (t) => t.formulaConfig?.engineKey === "field_density_compaction"
  );
  assert("slump type present", !!slump);
  assert("field density type present", !!fieldDensity);

  const techJar = await login(roles[2].email);
  const engJar = await login(roles[1].email);

  r = await api(techJar, "POST", `/api/projects/${projectId}/test-results`, {
    testTypeId: slump.id,
    chainageFrom: "1+000",
    chainageTo: "1+020",
    lane: "LEFT",
    rawInputs: { slumpMm: 40 },
  });
  assert(
    "enter simple slump",
    r.status === 201 && r.json.data.result.status === "PENDING_REVIEW",
    r.text
  );
  const slumpId = r.json.data.result.id as string;

  r = await api(techJar, "POST", `/api/projects/${projectId}/test-results`, {
    testTypeId: fieldDensity.id,
    chainageFrom: "2+000",
    chainageTo: "2+025",
    lane: "CENTER",
    rawInputs: {
      mdd: 1.8,
      wetSoilMass: 2000,
      holeVolume: 1000,
      moisturePct: 8,
    },
  });
  assert(
    "enter composite field density PASS",
    r.status === 201 && r.json.data.result.passFail === "PASS",
    r.text
  );
  const fdId = r.json.data.result.id as string;

  r = await api(engJar, "POST", `/api/test-results/${slumpId}/reject`, {
    reason: "Reading looks low for this pour — please recheck cone.",
  });
  assert("reject slump", r.status === 200 && r.json.data.result.status === "REJECTED", r.text);

  r = await api(techJar, "POST", `/api/projects/${projectId}/test-results`, {
    testTypeId: slump.id,
    chainageFrom: "1+000",
    chainageTo: "1+020",
    lane: "LEFT",
    rawInputs: { slumpMm: 75 },
    supersedesId: slumpId,
  });
  assert(
    "resubmit slump",
    r.status === 201 && r.json.data.result.status === "PENDING_REVIEW",
    r.text
  );
  const slump2Id = r.json.data.result.id as string;

  r = await api(engJar, "POST", `/api/test-results/${slump2Id}/approve`);
  assert("approve resubmitted slump", r.status === 200 && r.json.data.result.status === "APPROVED", r.text);

  r = await api(engJar, "POST", `/api/test-results/${fdId}/approve`);
  assert("approve field density", r.status === 200 && r.json.data.result.status === "APPROVED", r.text);

  r = await api(jar, "GET", `/api/projects/${projectId}/reports/${slump2Id}`);
  assert("individual PDF", r.status === 200 && r.text.startsWith("%PDF"), `status=${r.status}`);

  r = await api(jar, "GET", `/api/projects/${projectId}/reports`);
  assert("full project PDF", r.status === 200 && r.text.startsWith("%PDF"), `status=${r.status}`);

  r = await api(jar, "GET", "/api/dashboard");
  assert("dashboard loads", r.status === 200, r.text);
  assert(
    "dashboard has tests",
    (r.json.data.stats.testsThisMonth as number) >= 2,
    JSON.stringify(r.json.data.stats)
  );

  r = await api(jar, "GET", `/api/projects/${projectId}/analytics`);
  assert("analytics loads", r.status === 200, r.text);
  assert(
    "analytics pass/fail reflected",
    (r.json.data.summary.total as number) >= 1,
    JSON.stringify(r.json.data.summary)
  );

  const up = await uploadAttachment(techJar, slump2Id);
  // approved/locked should block attachments
  assert(
    "attachment blocked after approve",
    up.status === 403,
    up.text
  );

  // enter pending for attachment
  r = await api(techJar, "POST", `/api/projects/${projectId}/test-results`, {
    testTypeId: slump.id,
    chainageFrom: "3+000",
    chainageTo: "3+020",
    lane: "RIGHT",
    rawInputs: { slumpMm: 60 },
  });
  const pendingAttachId = r.json.data.result.id as string;
  const up2 = await uploadAttachment(techJar, pendingAttachId);
  assert("upload attachment on pending", up2.status === 201, up2.text);

  // Billing: Starter allows 2 projects — create second OK, third blocked
  r = await api(jar, "POST", "/api/projects", {
    roadName: `QA Road B ${stamp}`,
    contractorName: "QA Contractor",
    chainageFrom: "0+000",
    chainageTo: "1+000",
    status: "ACTIVE",
  });
  assert("second project (starter limit 2)", r.status === 201, r.text);

  r = await api(jar, "POST", "/api/projects", {
    roadName: `QA Road C ${stamp}`,
    contractorName: "QA Contractor",
    chainageFrom: "0+000",
    chainageTo: "1+000",
    status: "ACTIVE",
  });
  assert(
    "third project blocked by plan",
    r.status === 403 && r.json?.code === "PLAN_LIMIT_PROJECTS",
    r.text
  );

  // Client viewer
  r = await api(jar, "POST", "/api/users", {
    name: "QA Client",
    email: `client.${stamp}@finalqa.demo`,
    password,
    role: "CLIENT_VIEWER",
    clientProjectId: projectId,
  });
  assert("invite CLIENT_VIEWER", r.status === 201, r.text);

  const clientJar = await login(`client.${stamp}@finalqa.demo`);
  r = await api(clientJar, "GET", "/api/client/project");
  assert("client portal data", r.status === 200, r.text);
  assert("client scoped project", r.json.data.project.id === projectId);
  const reportIds = (r.json.data.reports as any[]).map((x) => x.id);
  assert("client sees approved", reportIds.includes(slump2Id));
  assert("client hides pending", !reportIds.includes(pendingAttachId));

  r = await api(clientJar, "GET", `/api/client/reports/${slump2Id}`);
  assert("client PDF download", r.status === 200 && r.text.startsWith("%PDF"));

  r = await api(clientJar, "GET", "/api/projects");
  assert("client blocked from staff projects", r.status === 403);

  return {
    companyId,
    projectId,
    adminEmail,
    adminJar: jar,
    engEmail: roles[1].email,
    techEmail: roles[2].email,
    pmEmail: roles[0].email,
    clientEmail: `client.${stamp}@finalqa.demo`,
    slump2Id,
    pendingAttachId,
    fdId,
  };
}

async function sectionTenantIsolation(stamp: string, companyA: { projectId: string; companyId: string }) {
  console.log("\n=== 2) Multi-tenant isolation ===");
  const jarB: Jar = new Map();
  let r = await api(jarB, "POST", "/api/auth/register", {
    companyName: `Other Co ${stamp}`,
    name: "Other Admin",
    email: `other.${stamp}@finalqa.demo`,
    password,
  });
  assert("register company B", r.status === 201, r.text);
  const companyBId = r.json.data.user.companyId as string;
  assert("distinct company ids", companyA.companyId !== companyBId);

  r = await api(jarB, "POST", "/api/projects", {
    roadName: `Other Road ${stamp}`,
    contractorName: "Other",
    chainageFrom: "0+000",
    chainageTo: "2+000",
    status: "ACTIVE",
  });
  assert("company B project", r.status === 201, r.text);
  const projectBId = r.json.data.project.id as string;

  r = await api(jarB, "GET", "/api/projects");
  const bProjects = r.json.data.projects as any[];
  assert("B cannot see A projects", !bProjects.some((p) => p.id === companyA.projectId));

  r = await api(jarB, "GET", `/api/projects/${companyA.projectId}`);
  assert("B blocked from A project detail", r.status === 404 || r.status === 403, String(r.status));

  r = await api(jarB, "GET", `/api/projects/${companyA.projectId}/test-results`);
  assert("B blocked from A test results", r.status === 404 || r.status === 403, String(r.status));

  r = await api(jarB, "GET", `/api/projects/${companyA.projectId}/analytics`);
  assert("B blocked from A analytics", r.status === 404 || r.status === 403, String(r.status));

  r = await api(jarB, "GET", `/api/projects/${companyA.projectId}/reports`);
  assert("B blocked from A full PDF", r.status === 404 || r.status === 403, String(r.status));

  r = await api(jarB, "GET", "/api/users");
  const bUsers = r.json.data.users as any[];
  assert("B users list loads", r.status === 200 && Array.isArray(bUsers));
  assert(
    "B users list has no company A admin",
    !bUsers.some((u) => u.email.includes(`admin.${stamp}@`)),
    JSON.stringify(bUsers.map((u) => u.email))
  );
  assert(
    "B users list has only company B admin initially",
    bUsers.length === 1 && bUsers[0].email === `other.${stamp}@finalqa.demo`
  );

  r = await api(jarB, "GET", "/api/dashboard");
  assert("B dashboard ok", r.status === 200);
  assert(
    "B dashboard not inflated by A",
    (r.json.data.stats.activeProjects as number) <= 2,
    JSON.stringify(r.json.data.stats)
  );

  r = await api(jarB, "GET", "/api/billing/usage");
  assert("B billing usage", r.status === 200);
  assert("B billing own plan", r.json.data.usage.projects.used >= 1);

  return { companyBId, projectBId, jarB };
}

async function sectionRbac(ctx: {
  adminJar: Jar;
  pmEmail: string;
  engEmail: string;
  techEmail: string;
  clientEmail: string;
  projectId: string;
  pendingAttachId: string;
  slump2Id: string;
}) {
  console.log("\n=== 3) Role-based access ===");

  const pmJar = await login(ctx.pmEmail);
  const engJar = await login(ctx.engEmail);
  const techJar = await login(ctx.techEmail);
  const clientJar = await login(ctx.clientEmail);

  // Users admin-only
  let r = await api(pmJar, "GET", "/api/users");
  assert("PM cannot list users", r.status === 403);
  r = await api(engJar, "GET", "/api/users");
  assert("SE cannot list users", r.status === 403);
  r = await api(techJar, "GET", "/api/users");
  assert("Tech cannot list users", r.status === 403);
  r = await api(clientJar, "GET", "/api/users");
  assert("Client cannot list users", r.status === 403);
  r = await api(ctx.adminJar, "GET", "/api/users");
  assert("Admin can list users", r.status === 200);

  // Billing admin-only
  r = await api(techJar, "GET", "/api/billing/usage");
  assert("Tech billing blocked", r.status === 403);
  r = await api(ctx.adminJar, "GET", "/api/billing/usage");
  assert("Admin billing ok", r.status === 200);

  // Branding admin-only
  r = await api(pmJar, "GET", "/api/company/branding");
  assert("PM branding blocked", r.status === 403);

  // Tech cannot approve/reject
  r = await api(techJar, "POST", `/api/test-results/${ctx.pendingAttachId}/approve`);
  assert("Tech cannot approve", r.status === 403);
  r = await api(techJar, "POST", `/api/test-results/${ctx.pendingAttachId}/reject`, {
    reason: "nope",
  });
  assert("Tech cannot reject", r.status === 403);

  // PM / SE can approve
  r = await api(pmJar, "POST", `/api/projects/${ctx.projectId}/test-results`, {
    testTypeId: (
      await api(pmJar, "GET", "/api/test-types")
    ).json.data.testTypes.find((t: any) => t.formulaConfig?.engineKey === "slump").id,
    chainageFrom: "4+000",
    chainageTo: "4+020",
    lane: "LEFT",
    rawInputs: { slumpMm: 55 },
  });
  assert("PM can create test", r.status === 201, r.text);
  const pmResultId = r.json.data.result.id as string;
  r = await api(engJar, "POST", `/api/test-results/${pmResultId}/approve`);
  assert("SE can approve", r.status === 200, r.text);

  // Client cannot hit staff APIs
  const staffPaths = [
    "/api/dashboard",
    "/api/projects",
    `/api/projects/${ctx.projectId}`,
    `/api/projects/${ctx.projectId}/test-results`,
    `/api/projects/${ctx.projectId}/analytics`,
    `/api/test-results/${ctx.slump2Id}`,
    "/api/test-types",
  ];
  for (const p of staffPaths) {
    r = await api(clientJar, "GET", p);
    assertSoft(`client 403 ${p}`, r.status === 403, String(r.status));
  }

  // Staff cannot use client APIs
  r = await api(techJar, "GET", "/api/client/project");
  assert("staff blocked from client API", r.status === 403);
}

async function sectionErrors() {
  console.log("\n=== 5) Error handling ===");
  const jar: Jar = new Map();

  let r = await api(jar, "GET", "/api/auth/me");
  assert("unauth me → 401", r.status === 401);
  assert("unauth has error message", typeof r.json?.error === "string" && r.json.error.length > 0);
  assertNoStack("unauth no stack", r.json, r.text);

  r = await api(jar, "POST", "/api/auth/login", { email: "nope@x.com", password: "wrong" });
  assert("bad login → 401", r.status === 401);
  assert("bad login message", !!r.json?.error);
  assertNoStack("bad login no stack", r.json, r.text);

  r = await api(jar, "POST", "/api/auth/register", {
    companyName: "X",
    name: "Y",
    email: "bad",
    password: "short",
  });
  assert("invalid register → 400", r.status === 400);
  assertNoStack("invalid register no stack", r.json, r.text);

  // Authenticated bad input
  const adminJar = await login("admin@pakroad.demo");
  r = await api(adminJar, "POST", "/api/projects", {
    roadName: "",
    contractorName: "",
    chainageFrom: "bad",
    chainageTo: "worse",
  });
  assert("invalid project → 400", r.status === 400);
  assert("friendly project error", typeof r.json?.error === "string");
  assertNoStack("invalid project no stack", r.json, r.text);

  r = await api(adminJar, "GET", "/api/projects/does-not-exist-id");
  assert("missing project → 404", r.status === 404);
  assertNoStack("404 no stack", r.json, r.text);
}

async function sectionPerfSanity(companyId: string) {
  console.log("\n=== 6) Performance sanity (~200 results) ===");
  const company = await prisma.company.findFirst({
    where: { id: companyId },
    select: { id: true },
  });
  assert("perf company exists", !!company);

  const project = await prisma.project.findFirst({
    where: { companyId },
    select: { id: true },
  });
  assert("perf project exists", !!project);

  const admin = await prisma.user.findFirst({
    where: { companyId, role: "ADMIN" },
    select: { id: true },
  });
  const tech = await prisma.user.findFirst({
    where: { companyId, role: "LAB_TECHNICIAN" },
    select: { id: true },
  });
  const slump = await prisma.testType.findFirst({
    where: { companyId, name: { contains: "Slump", mode: "insensitive" } },
    select: { id: true, formulaConfig: true },
  });
  assert("perf users/types", !!(admin && tech && slump));

  const existing = await prisma.testResult.count({
    where: { companyId, projectId: project!.id },
  });
  const need = Math.max(0, 200 - existing);
  if (need > 0) {
    const rows = Array.from({ length: need }, (_, i) => {
      const n = existing + i;
      const km = Math.floor(n / 10);
      const m = (n % 10) * 10;
      const from = `${km}+${String(m).padStart(3, "0")}`;
      const to = `${km}+${String(m + 20).padStart(3, "0")}`;
      const pass = n % 3 !== 0;
      return {
        companyId,
        projectId: project!.id,
        testTypeId: slump!.id,
        enteredByUserId: tech!.id,
        approvedByUserId: admin!.id,
        chainageFrom: from,
        chainageTo: to,
        lane: (["LEFT", "RIGHT", "CENTER"] as const)[n % 3],
        status: "APPROVED" as const,
        locked: true,
        rawInputs: { slumpMm: pass ? 70 : 10 },
        calculatedOutputs: {
          slumpMm: pass ? 70 : 10,
          enginePassFail: pass ? "PASS" : "FAIL",
          engineKey: "slump",
        },
        enteredAt: new Date(Date.now() - (need - i) * 3600_000),
        approvedAt: new Date(Date.now() - (need - i) * 3600_000 + 60_000),
      };
    });
    // batch create
    for (let i = 0; i < rows.length; i += 50) {
      await prisma.testResult.createMany({ data: rows.slice(i, i + 50) });
    }
  }

  const count = await prisma.testResult.count({
    where: { companyId, projectId: project!.id },
  });
  assert(">=200 test results seeded", count >= 200, `count=${count}`);

  const jar = await login(
    (
      await prisma.user.findFirst({
        where: { companyId, role: "ADMIN" },
        select: { email: true },
      })
    )!.email
  );

  const t0 = Date.now();
  let r = await api(jar, "GET", `/api/projects/${project!.id}/test-results`);
  const listMs = Date.now() - t0;
  assert("list test results 200", r.status === 200, r.text);
  assertSoft("list test results < 8s", listMs < 8000, `${listMs}ms`);

  const t1 = Date.now();
  r = await api(jar, "GET", "/api/dashboard");
  const dashMs = Date.now() - t1;
  assert("dashboard with volume 200", r.status === 200);
  assertSoft("dashboard < 8s", dashMs < 8000, `${dashMs}ms`);

  const t2 = Date.now();
  r = await api(jar, "GET", `/api/projects/${project!.id}/analytics`);
  const anMs = Date.now() - t2;
  assert("analytics with volume 200", r.status === 200);
  assertSoft("analytics < 8s", anMs < 8000, `${anMs}ms`);

  console.log(`  timings: list=${listMs}ms dashboard=${dashMs}ms analytics=${anMs}ms`);
}

async function main() {
  console.log(`Final QA base: ${base}`);
  const stamp = Date.now().toString(36);

  const health = await api(new Map(), "GET", "/api/health");
  assert("health ok", health.status === 200 && health.json?.status === "ok", health.text);

  const journey = await sectionJourney(stamp);
  await sectionTenantIsolation(stamp, {
    projectId: journey.projectId,
    companyId: journey.companyId,
  });
  await sectionRbac(journey);
  await sectionErrors();
  await sectionPerfSanity(journey.companyId);

  console.log("\n==== FINAL QA SUMMARY ====");
  console.log(`PASS: ${passed}`);
  console.log(`FAIL: ${failed}`);
  if (failed > 0) {
    console.error("Failures:\n" + failures.map((f) => ` - ${f}`).join("\n"));
    process.exit(1);
  }
  console.log("ALL FINAL QA CHECKS PASSED");
}

main()
  .catch((e) => {
    console.error(e);
    console.error(`\nPASS so far: ${passed}  FAIL: ${failed}`);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
