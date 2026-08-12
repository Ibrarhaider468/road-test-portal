/**
 * Smoke test: create a field-density result via API and confirm PASS/FAIL storage.
 * Usage: npx tsx scripts/test-test-results-flow.ts [baseUrl]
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
  assert("login", r.status === 200, r.text);

  r = await api(jar, "GET", "/api/projects");
  assert("projects", r.status === 200 && r.json.data.projects.length > 0, r.text);
  const projectId = r.json.data.projects[0].id as string;

  r = await api(jar, "GET", "/api/test-types");
  assert("test types", r.status === 200, r.text);
  const fieldDensity = (r.json.data.testTypes as any[]).find(
    (t) => t.formulaConfig?.engineKey === "field_density_compaction"
  );
  assert("field density type exists", !!fieldDensity);

  // Known FAIL case: ~90.91% < 95%
  r = await api(jar, "POST", `/api/projects/${projectId}/test-results`, {
    testTypeId: fieldDensity.id,
    chainageFrom: "12+100",
    chainageTo: "12+120",
    lane: "LEFT",
    rawInputs: {
      mdd: 1.85,
      wetSoilMass: 1850,
      holeVolume: 1000,
      moisturePct: 10,
    },
  });
  assert("create FAIL result", r.status === 201, r.text);
  assert("stored FAIL", r.json.data.result.passFail === "FAIL", r.text);
  assert("pending review", r.json.data.result.status === "PENDING_REVIEW", r.text);
  const failId = r.json.data.result.id as string;

  // Known PASS case
  r = await api(jar, "POST", `/api/projects/${projectId}/test-results`, {
    testTypeId: fieldDensity.id,
    chainageFrom: "12+200",
    chainageTo: "12+220",
    lane: "RIGHT",
    rawInputs: {
      mdd: 1.8,
      wetSoilMass: 2000,
      holeVolume: 1000,
      moisturePct: 8,
    },
  });
  assert("create PASS result", r.status === 201 && r.json.data.result.passFail === "PASS", r.text);

  r = await api(jar, "GET", `/api/projects/${projectId}/test-results?passFail=FAIL`);
  assert(
    "filter FAIL",
    r.status === 200 && r.json.data.results.some((x: any) => x.id === failId),
    r.text
  );

  // Threshold override: lower min to 90 → previous FAIL inputs should PASS
  r = await api(jar, "POST", `/api/projects/${projectId}/test-results`, {
    testTypeId: fieldDensity.id,
    chainageFrom: "12+300",
    chainageTo: "12+320",
    lane: "CENTER",
    rawInputs: {
      mdd: 1.85,
      wetSoilMass: 1850,
      holeVolume: 1000,
      moisturePct: 10,
    },
    thresholdOverrides: { minDegreeOfCompactionPct: 90 },
  });
  assert("override threshold PASS", r.status === 201 && r.json.data.result.passFail === "PASS", r.text);

  // Cleanup created results from this smoke run
  await prisma.testResult.deleteMany({
    where: {
      projectId,
      chainageFrom: { in: ["12+100", "12+200", "12+300"] },
    },
  });

  console.log("\nTEST RESULTS API SMOKE PASSED");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
