/**
 * Phase 11 CLIENT_VIEWER access-control verification.
 * Usage: npx tsx scripts/test-client-viewer.ts [baseUrl]
 */
import { prisma } from "../lib/prisma";
import { hashPassword } from "../lib/auth";

const base = process.argv[2] || "http://localhost:3005";

type Jar = Map<string, string>;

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
  path: string,
  body?: unknown
): Promise<{ status: number; json: any; text: string }> {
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
    /* html/pdf */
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

async function main() {
  const stamp = Date.now().toString(36);
  const password = "Password123!";
  console.log(`Base: ${base}`);

  const company = await prisma.company.findFirst({
    where: { name: "PakRoad Materials Lab" },
    select: { id: true },
  });
  assert("demo company exists", Boolean(company));

  await prisma.company.update({
    where: { id: company!.id },
    data: { subscriptionPlan: "ENTERPRISE", brandPrimaryColor: "#123456" },
  });

  let projects = await prisma.project.findMany({
    where: { companyId: company!.id },
    orderBy: { createdAt: "asc" },
    select: { id: true, roadName: true },
    take: 2,
  });
  if (projects.length < 2) {
    const extra = await prisma.project.create({
      data: {
        companyId: company!.id,
        roadName: `Client ACL Other Project ${stamp}`,
        contractorName: "Other Contractor",
        chainageFrom: "0+000",
        chainageTo: "1+000",
        status: "ACTIVE",
      },
      select: { id: true, roadName: true },
    });
    projects = [...projects, extra];
  }
  assert("at least 2 projects", projects.length >= 2, `got ${projects.length}`);
  const scoped = projects[0];
  const other = projects[1];
  let createdOtherProjectId: string | null =
    other.roadName.includes("Client ACL Other Project") ? other.id : null;

  const approved = await prisma.testResult.findFirst({
    where: {
      companyId: company!.id,
      projectId: scoped.id,
      status: "APPROVED",
      locked: true,
    },
    select: { id: true },
  });
  assert("approved result on scoped project", Boolean(approved), "seed/approve a result first");

  const pending = await prisma.testResult.findFirst({
    where: {
      companyId: company!.id,
      projectId: scoped.id,
      status: { in: ["PENDING_REVIEW", "REJECTED"] },
    },
    select: { id: true, status: true },
  });

  const clientEmail = `client.${stamp}@pakroad.demo`;
  const passwordHash = await hashPassword(password);
  const clientUser = await prisma.user.create({
    data: {
      companyId: company!.id,
      name: "Client Viewer Test",
      email: clientEmail,
      passwordHash,
      role: "CLIENT_VIEWER",
      clientProjectId: scoped.id,
    },
    select: { id: true },
  });

  const jar: Jar = new Map();
  let r = await api(jar, "POST", "/api/auth/login", { email: clientEmail, password });
  assert("client login", r.status === 200 && r.json?.data?.user?.role === "CLIENT_VIEWER");
  assert("clientProjectId in session", r.json.data.user.clientProjectId === scoped.id);

  r = await api(jar, "GET", "/api/client/project");
  assert("client project portal 200", r.status === 200, String(r.status));
  assert("portal project is scoped", r.json.data.project.id === scoped.id);
  const reportIds: string[] = (r.json.data.reports || []).map((x: any) => x.id);
  assert("approved report listed", reportIds.includes(approved!.id));
  if (pending) {
    assert("pending/rejected not listed", !reportIds.includes(pending.id));
  }

  r = await api(jar, "GET", `/api/client/reports/${approved!.id}`);
  assert(
    "download approved PDF",
    r.status === 200 && r.text.startsWith("%PDF"),
    `status=${r.status}`
  );

  if (pending) {
    r = await api(jar, "GET", `/api/client/reports/${pending.id}`);
    assert("cannot download pending/rejected PDF", r.status === 404 || r.status === 403);
  }

  // Staff APIs blocked
  r = await api(jar, "GET", "/api/projects");
  assert("staff projects blocked", r.status === 403 && r.json?.code === "CLIENT_PORTAL_ONLY");

  r = await api(jar, "GET", "/api/dashboard");
  assert("dashboard blocked", r.status === 403);

  r = await api(jar, "GET", "/api/users");
  assert("users admin blocked", r.status === 403);

  r = await api(jar, "GET", `/api/projects/${other.id}`);
  assert("other project detail blocked", r.status === 403);

  r = await api(jar, "GET", `/api/projects/${scoped.id}/test-results`);
  assert("staff test-results blocked", r.status === 403);

  r = await api(jar, "GET", `/api/projects/${other.id}/reports/${approved!.id}`);
  assert("staff report on other project blocked", r.status === 403);

  // Branding GET is admin-only
  r = await api(jar, "GET", "/api/company/branding");
  assert("branding admin blocked", r.status === 403);

  // Admin can set branding on Enterprise
  const adminJar: Jar = new Map();
  r = await api(adminJar, "POST", "/api/auth/login", {
    email: "admin@pakroad.demo",
    password,
  });
  assert("admin login", r.status === 200);

  r = await api(adminJar, "GET", "/api/company/branding");
  assert("admin branding get", r.status === 200 && r.json?.data?.enterprise === true);

  console.log("----");
  console.log("All CLIENT_VIEWER access-control checks passed.");
  console.log(`Client user: ${clientEmail} / ${password}`);
  console.log(`Scoped project: ${scoped.roadName} (${scoped.id})`);

  // Cleanup temp resources (audit logs may retain the userId via SetNull / restrict)
  await prisma.auditLog.deleteMany({ where: { userId: clientUser.id } }).catch(() => undefined);
  await prisma.user.delete({ where: { id: clientUser.id } }).catch(() => undefined);
  if (createdOtherProjectId) {
    await prisma.project.delete({ where: { id: createdOtherProjectId } }).catch(() => undefined);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
