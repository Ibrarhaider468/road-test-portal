/**
 * Phase 8 attachment upload/delete verification.
 * Usage: npx tsx scripts/test-attachments.ts [baseUrl]
 */
import fs from "fs";
import path from "path";
import { prisma } from "../lib/prisma";

const base = process.argv[2] || "http://localhost:3005";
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

async function apiJson(jar: Jar, method: string, pathName: string, body?: unknown) {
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
  return { status: res.status, json, text, res };
}

function assert(name: string, cond: boolean, detail = "") {
  if (!cond) {
    console.error(`FAIL: ${name} ${detail}`);
    throw new Error(name);
  }
  console.log(`PASS: ${name}`);
}

/** Minimal valid 1x1 PNG */
function tinyPng(): Buffer {
  return Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64"
  );
}

function tinyPdf(): Buffer {
  return Buffer.from(
    `%PDF-1.1
1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj
2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj
3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R >>endobj
4 0 obj<< /Length 44 >>stream
BT /F1 24 Tf 50 100 Td (Lab Cert) Tj ET
endstream
endobj
xref
0 5
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000214 00000 n 
trailer<< /Size 5 /Root 1 0 R >>
startxref
306
%%EOF`
  );
}

async function uploadFile(
  jar: Jar,
  resultId: string,
  fileName: string,
  mime: string,
  buf: Buffer
) {
  const form = new FormData();
  form.append("file", new Blob([buf], { type: mime }), fileName);
  const res = await fetch(`${base}/api/test-results/${resultId}/attachments`, {
    method: "POST",
    headers: jar.size ? { Cookie: cookieHeader(jar) } : {},
    body: form,
  });
  storeCookies(jar, res);
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const jar: Jar = new Map();

  let r = await apiJson(jar, "POST", "/api/auth/login", {
    email: "labtech@pakroad.demo",
    password: "Password123!",
  });
  assert("login labtech", r.status === 200, r.text);

  r = await apiJson(jar, "GET", "/api/projects");
  const projectId = r.json.data.projects[0].id as string;

  r = await apiJson(jar, "GET", "/api/test-types");
  const slump = (r.json.data.testTypes as any[]).find(
    (t) => t.formulaConfig?.engineKey === "slump"
  );
  assert("slump type", !!slump);

  r = await apiJson(jar, "POST", `/api/projects/${projectId}/test-results`, {
    testTypeId: slump.id,
    chainageFrom: "15+000",
    chainageTo: "15+025",
    lane: "CENTER",
    rawInputs: { slumpMm: 70 },
  });
  assert("create pending result", r.status === 201, r.text);
  const resultId = r.json.data.result.id as string;

  // Reject bad type
  let up = await uploadFile(
    jar,
    resultId,
    "notes.txt",
    "text/plain",
    Buffer.from("hello")
  );
  assert("reject non-image/pdf", up.status === 400, JSON.stringify(up.json));

  // Upload PNG
  up = await uploadFile(jar, resultId, "site-photo.png", "image/png", tinyPng());
  assert("upload png", up.status === 201, JSON.stringify(up.json));
  const pngAtt = up.json.data.attachments[0];
  assert("png isImage", pngAtt.isImage === true);
  assert("png url", typeof pngAtt.fileUrl === "string" && pngAtt.fileUrl.length > 0);

  // Fetch thumbnail bytes
  const imgRes = await fetch(`${base}${pngAtt.fileUrl}`, {
    headers: { Cookie: cookieHeader(jar) },
  });
  assert("png downloadable", imgRes.status === 200, String(imgRes.status));
  assert(
    "png content-type",
    (imgRes.headers.get("content-type") || "").includes("image/png")
  );
  const imgBuf = Buffer.from(await imgRes.arrayBuffer());
  fs.writeFileSync(path.join(outDir, "attachment-thumb.png"), imgBuf);
  assert("png magic", imgBuf[0] === 0x89 && imgBuf[1] === 0x50);

  // Upload PDF
  up = await uploadFile(
    jar,
    resultId,
    "lab-certificate.pdf",
    "application/pdf",
    tinyPdf()
  );
  assert("upload pdf", up.status === 201, JSON.stringify(up.json));
  const pdfAtt = up.json.data.attachments[0];
  const pdfRes = await fetch(`${base}${pdfAtt.fileUrl}`, {
    headers: { Cookie: cookieHeader(jar) },
  });
  assert("pdf downloadable", pdfRes.status === 200);
  const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
  fs.writeFileSync(path.join(outDir, "attachment-cert.pdf"), pdfBuf);
  assert("pdf magic", pdfBuf.subarray(0, 4).toString() === "%PDF");

  // Detail includes attachments
  r = await apiJson(jar, "GET", `/api/test-results/${resultId}`);
  assert(
    "detail has 2 attachments",
    r.json.data.result.attachments.length === 2,
    String(r.json.data.result.attachments.length)
  );

  // Delete PNG while unlocked
  r = await apiJson(jar, "DELETE", `/api/attachments/${pngAtt.id}`);
  assert("delete while unlocked", r.status === 200, r.text);

  // Approve as engineer
  const eng: Jar = new Map();
  r = await apiJson(eng, "POST", "/api/auth/login", {
    email: "engineer@pakroad.demo",
    password: "Password123!",
  });
  assert("login engineer", r.status === 200, r.text);
  r = await apiJson(eng, "POST", `/api/test-results/${resultId}/approve`);
  assert("approve", r.status === 200, r.text);

  // Delete blocked after lock
  r = await apiJson(eng, "DELETE", `/api/attachments/${pdfAtt.id}`);
  assert("delete blocked when locked", r.status === 403, r.text);

  // Upload blocked when locked
  up = await uploadFile(eng, resultId, "after-lock.png", "image/png", tinyPng());
  assert("upload blocked when locked", up.status === 403, JSON.stringify(up.json));

  // Cleanup
  await prisma.auditLog.deleteMany({
    where: {
      OR: [
        { entityId: resultId },
        { entityType: "Attachment", details: { path: ["testResultId"], equals: resultId } },
      ],
    },
  });
  await prisma.attachment.deleteMany({ where: { testResultId: resultId } });
  await prisma.testResult.delete({ where: { id: resultId } });

  console.log("\nALL ATTACHMENT CHECKS PASSED");
  console.log("Sample files in", outDir);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
