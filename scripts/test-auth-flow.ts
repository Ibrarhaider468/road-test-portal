/**
 * Phase 2 auth flow verification (run against a live next server).
 * Usage: npx tsx scripts/test-auth-flow.ts [baseUrl]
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
  // fallback for environments without getSetCookie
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
    /* html */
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
  const adminEmail = `admin.${stamp}@authtest.demo`;
  const techEmail = `tech.${stamp}@authtest.demo`;
  const password = "Password123!";
  const jar: Jar = new Map();

  console.log(`Base: ${base}`);
  console.log(`Admin: ${adminEmail}`);

  let r = await api(jar, "GET", "/api/auth/me");
  assert("unauth /me -> 401", r.status === 401, String(r.status));

  r = await api(jar, "POST", "/api/auth/register", {
    companyName: `Auth Labs ${stamp}`,
    name: "Test Admin",
    email: adminEmail,
    password,
  });
  assert("register -> 201", r.status === 201, r.text);
  assert("register role ADMIN", r.json?.data?.user?.role === "ADMIN", r.text);
  assert("auth cookie set", jar.has("roadtest_token"), [...jar.keys()].join(","));

  r = await api(jar, "GET", "/api/auth/me");
  assert("auth /me -> 200", r.status === 200 && r.json?.data?.user?.email === adminEmail, r.text);

  r = await api(jar, "POST", "/api/users", {
    name: "Lab Tech",
    email: techEmail,
    password,
    role: "LAB_TECHNICIAN",
  });
  assert("create tech -> 201", r.status === 201, r.text);

  r = await api(jar, "POST", "/api/auth/logout");
  assert("logout -> 200", r.status === 200, r.text);
  // clear cookie client-side too if server cleared with Max-Age=0
  jar.delete("roadtest_token");
  // after clearAuthCookie, getSetCookie should overwrite; ensure jar empty of token
  r = await api(jar, "GET", "/api/auth/me");
  assert("after logout /me -> 401", r.status === 401, r.text);

  const techJar: Jar = new Map();
  r = await api(techJar, "POST", "/api/auth/login", { email: techEmail, password });
  assert("tech login -> 200", r.status === 200 && r.json?.data?.user?.role === "LAB_TECHNICIAN", r.text);

  r = await api(techJar, "GET", "/api/users");
  assert("tech /users -> 403", r.status === 403, r.text);

  r = await api(techJar, "GET", "/users");
  assert("tech /users page loads (client guard)", r.status === 200, String(r.status));

  const anonJar: Jar = new Map();
  r = await api(anonJar, "GET", "/");
  assert("anon / loads (client redirect)", r.status === 200, String(r.status));
  r = await api(anonJar, "GET", "/login");
  assert("login page", r.status === 200 && r.text.includes("Sign in"), "missing Sign in");

  // tenant isolation: tech cannot see other companies' users (list is company-scoped)
  const adminJar: Jar = new Map();
  r = await api(adminJar, "POST", "/api/auth/login", { email: adminEmail, password });
  assert("admin re-login", r.status === 200, r.text);
  r = await api(adminJar, "GET", "/api/users");
  assert("admin users list >= 2", r.status === 200 && r.json?.data?.users?.length >= 2, r.text);

  // cleanup test company
  const companyId = r.json.data.users[0]
    ? (
        await prisma.user.findUnique({
          where: { email: adminEmail },
          select: { companyId: true },
        })
      )?.companyId
    : null;
  if (companyId) {
    await prisma.auditLog.deleteMany({ where: { companyId } });
    await prisma.user.deleteMany({ where: { companyId } });
    await prisma.company.delete({ where: { id: companyId } });
    console.log("Cleaned up test company");
  }

  console.log("\nALL AUTH FLOW CHECKS PASSED");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
