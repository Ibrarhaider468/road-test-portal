/**
 * Phase 6 PDF report verification.
 * Usage: npx tsx scripts/test-pdf-reports.ts [baseUrl]
 */
import fs from "fs";
import path from "path";
import { prisma } from "../lib/prisma";

const base = process.argv[2] || "http://localhost:3003";
const outDir = path.join(process.cwd(), "tmp-reports");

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
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/pdf")) {
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, json: null as any, text: "", buf, contentType };
  }
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* ignore */
  }
  return { status: res.status, json, text, buf: null as Buffer | null, contentType };
}

function assert(name: string, cond: boolean, detail = "") {
  if (!cond) {
    console.error(`FAIL: ${name} ${detail}`);
    throw new Error(name);
  }
  console.log(`PASS: ${name}`);
}

function isValidPdf(buf: Buffer): boolean {
  return buf.length > 100 && buf.subarray(0, 5).toString("utf8") === "%PDF-";
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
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
  const slump = (r.json.data.testTypes as any[]).find(
    (t) => t.formulaConfig?.engineKey === "slump"
  );
  assert("slump type", !!slump);

  // Create + approve a fresh result for PDF
  r = await api(jar, "POST", `/api/projects/${projectId}/test-results`, {
    testTypeId: slump.id,
    chainageFrom: "14+000",
    chainageTo: "14+025",
    lane: "CENTER",
    rawInputs: { slumpMm: 60 },
  });
  assert("create result", r.status === 201, r.text);
  const pendingId = r.json.data.result.id as string;

  // Pending cannot export
  r = await api(jar, "GET", `/api/projects/${projectId}/reports/${pendingId}`);
  assert("pending blocked", r.status === 403, r.text || String(r.status));

  r = await api(jar, "POST", `/api/test-results/${pendingId}/approve`);
  assert("approve", r.status === 200 && r.json.data.result.locked === true, r.text);
  const approvedId = pendingId;

  // Single PDF
  r = await api(jar, "GET", `/api/projects/${projectId}/reports/${approvedId}`);
  assert("single pdf status", r.status === 200, r.text);
  assert("single pdf content-type", (r.contentType || "").includes("pdf"), r.contentType);
  assert("single pdf valid", !!r.buf && isValidPdf(r.buf), `len=${r.buf?.length}`);
  const singlePath = path.join(outDir, `single-${approvedId.slice(0, 8)}.pdf`);
  fs.writeFileSync(singlePath, r.buf!);
  console.log(`Wrote ${singlePath} (${r.buf!.length} bytes)`);

  // Metadata + page count checks from PDF objects
  const asText = r.buf!.toString("latin1");
  assert("pdf title/author meta", /Slump Test Report/.test(asText) && /PakRoad Materials Lab/.test(asText));
  const countMatch = asText.match(/\/Type\s*\/Pages[\s\S]*?\/Count\s+(\d+)/);
  const pageCount = countMatch ? Number(countMatch[1]) : -1;
  assert("single pdf page count sane", pageCount >= 1 && pageCount <= 2, `pages=${pageCount}`);

  // Full report
  r = await api(jar, "GET", `/api/projects/${projectId}/reports`);
  assert("full pdf status", r.status === 200, r.text);
  assert("full pdf valid", !!r.buf && isValidPdf(r.buf), `len=${r.buf?.length}`);
  const fullPath = path.join(outDir, `full-${projectId.slice(0, 8)}.pdf`);
  fs.writeFileSync(fullPath, r.buf!);
  console.log(`Wrote ${fullPath} (${r.buf!.length} bytes)`);

  // Rejected cannot export
  r = await api(jar, "POST", `/api/projects/${projectId}/test-results`, {
    testTypeId: slump.id,
    chainageFrom: "14+100",
    chainageTo: "14+120",
    lane: "LEFT",
    rawInputs: { slumpMm: 10 },
  });
  const rejectId = r.json.data.result.id as string;
  r = await api(jar, "POST", `/api/test-results/${rejectId}/reject`, {
    reason: "Out of range for PDF gate test",
  });
  assert("reject for gate", r.status === 200, r.text);
  r = await api(jar, "GET", `/api/projects/${projectId}/reports/${rejectId}`);
  assert("rejected blocked", r.status === 403, r.text || String(r.status));

  // Cleanup created records (keep PDFs on disk for inspection)
  await prisma.auditLog.deleteMany({
    where: { entityType: "TestResult", entityId: { in: [approvedId, rejectId] } },
  });
  await prisma.testResult.deleteMany({ where: { id: { in: [approvedId, rejectId] } } });

  console.log("\nALL PDF REPORT CHECKS PASSED");
  console.log(`Inspect files in: ${outDir}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
