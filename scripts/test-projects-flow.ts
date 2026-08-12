/**
 * Phase 3 projects flow + tenant isolation.
 * Usage: npx tsx scripts/test-projects-flow.ts [baseUrl]
 */
import { prisma } from "../lib/prisma";

const base = process.argv[2] || "http://localhost:3001";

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
    throw new Error(`Assertion failed: ${name}`);
  }
  console.log(`PASS: ${name}`);
}

async function registerCompany(prefix: string) {
  const stamp = `${prefix}-${Date.now().toString(36)}`;
  const jar: Jar = new Map();
  const email = `admin.${stamp}@projtest.demo`;
  const password = "Password123!";
  const r = await api(jar, "POST", "/api/auth/register", {
    companyName: `Proj Co ${stamp}`,
    name: `${prefix} Admin`,
    email,
    password,
  });
  assert(`${prefix} register`, r.status === 201, r.text);
  return { jar, email, password, companyId: r.json.data.user.companyId as string };
}

async function main() {
  console.log(`Base: ${base}`);

  const a = await registerCompany("A");
  const b = await registerCompany("B");

  // Create assignable users in company A
  const techEmail = `tech.${Date.now().toString(36)}@projtest.demo`;
  const engEmail = `eng.${Date.now().toString(36)}@projtest.demo`;
  let r = await api(a.jar, "POST", "/api/users", {
    name: "Tech One",
    email: techEmail,
    password: "Password123!",
    role: "LAB_TECHNICIAN",
  });
  assert("create tech", r.status === 201, r.text);
  const techId = r.json.data.user.id as string;

  r = await api(a.jar, "POST", "/api/users", {
    name: "Engineer One",
    email: engEmail,
    password: "Password123!",
    role: "SITE_ENGINEER",
  });
  assert("create engineer", r.status === 201, r.text);
  const engId = r.json.data.user.id as string;

  // Lab tech cannot create project
  const techJar: Jar = new Map();
  r = await api(techJar, "POST", "/api/auth/login", {
    email: techEmail,
    password: "Password123!",
  });
  assert("tech login", r.status === 200, r.text);
  r = await api(techJar, "POST", "/api/projects", {
    roadName: "Should Fail Road",
    contractorName: "X",
    chainageFrom: "0+000",
    chainageTo: "1+000",
  });
  assert("tech cannot create", r.status === 403, r.text);

  // Create project in A with assignments + chainage normalization
  r = await api(a.jar, "POST", "/api/projects", {
    roadName: "M-2 Motorway Package 3",
    contractorName: "Northern Builders",
    chainageFrom: "10+5",
    chainageTo: "15+200",
    status: "ACTIVE",
    assigneeIds: [techId, engId],
  });
  assert("create project", r.status === 201, r.text);
  const project = r.json.data.project;
  assert("chainage normalized from", project.chainageFrom === "10+005", project.chainageFrom);
  assert("chainage label", project.chainageLabel === "10+005 to 15+200", project.chainageLabel);
  assert("assignments count", project.assignments.length === 2, String(project.assignments.length));
  const projectId = project.id as string;

  // List for A includes it
  r = await api(a.jar, "GET", "/api/projects");
  assert(
    "A list includes project",
    r.status === 200 && r.json.data.projects.some((p: any) => p.id === projectId),
    r.text
  );

  // Company B cannot see it
  r = await api(b.jar, "GET", "/api/projects");
  assert(
    "B list excludes A's project",
    r.status === 200 && !r.json.data.projects.some((p: any) => p.id === projectId),
    r.text
  );

  r = await api(b.jar, "GET", `/api/projects/${projectId}`);
  assert("B get by id -> 404", r.status === 404, r.text);

  r = await api(b.jar, "PUT", `/api/projects/${projectId}`, { roadName: "Hacked" });
  assert("B update -> 404", r.status === 404, r.text);

  // Edit project in A
  r = await api(a.jar, "PUT", `/api/projects/${projectId}`, {
    roadName: "M-2 Motorway Package 3 (Revised)",
    chainageFrom: "10+000",
    chainageTo: "16+000",
    status: "ON_HOLD",
    assigneeIds: [techId],
  });
  assert("A update ok", r.status === 200, r.text);
  assert("updated name", r.json.data.project.roadName.includes("Revised"), r.text);
  assert("updated assignments", r.json.data.project.assignments.length === 1, r.text);
  assert(
    "updated chainage label",
    r.json.data.project.chainageLabel === "10+000 to 16+000",
    r.json.data.project.chainageLabel
  );

  // Tech can view
  r = await api(techJar, "GET", `/api/projects/${projectId}`);
  assert("tech can view", r.status === 200, r.text);

  // Pages render
  r = await api(a.jar, "GET", "/projects");
  assert("projects page", r.status === 200, String(r.status));
  r = await api(a.jar, "GET", "/projects/new");
  assert("new project page", r.status === 200, String(r.status));
  r = await api(a.jar, "GET", `/projects/${projectId}`);
  assert("detail page", r.status === 200, String(r.status));

  // Cleanup both companies
  for (const companyId of [a.companyId, b.companyId]) {
    await prisma.auditLog.deleteMany({ where: { companyId } });
    await prisma.projectAssignment.deleteMany({ where: { companyId } });
    await prisma.project.deleteMany({ where: { companyId } });
    await prisma.user.deleteMany({ where: { companyId } });
    await prisma.company.delete({ where: { id: companyId } });
  }
  console.log("Cleaned up test companies");
  console.log("\nALL PROJECT FLOW CHECKS PASSED");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
