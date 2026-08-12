import PDFDocument from "pdfkit";
import { formatChainageRange } from "@/utils/chainage";

export type ReportCompany = {
  name: string;
  logoUrl: string | null;
  subscriptionPlan?: string;
  brandPrimaryColor?: string | null;
  /** Optional in-memory logo bytes for PDFKit image embed */
  logoBuffer?: Buffer | null;
};

export type ReportProject = {
  roadName: string;
  contractorName: string;
  chainageFrom: string;
  chainageTo: string;
};

export type ReportPerson = {
  name: string;
  role: string;
};

export type ReportTestResult = {
  id: string;
  testTypeName: string;
  chainageFrom: string;
  chainageTo: string;
  lane: string;
  status: string;
  passFail: string | null;
  rawInputs: Record<string, unknown>;
  calculatedOutputs: Record<string, unknown> | null;
  enteredAt: Date | string;
  approvedAt: Date | string | null;
  enteredBy: ReportPerson;
  approvedBy: ReportPerson | null;
};

const MARGIN = 48;
const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const FOOTER_Y = PAGE_HEIGHT - 36;
const CONTENT_BOTTOM = FOOTER_Y - 16;

const COLORS = {
  navy: "#0F2A47",
  orange: "#FF6B00",
  gray: "#64748B",
  lightGray: "#E2E8F0",
  pass: "#047857",
  fail: "#B91C1C",
  black: "#0F172A",
};

function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-PK", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function humanKey(key: string): string {
  const spaced = key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/Pct$/i, " %")
    .replace(/Mm$/i, " (mm)")
    .replace(/Mpa$/i, " (MPa)")
    .trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function flattenEntries(
  obj: Record<string, unknown> | null | undefined,
  prefix = ""
): Array<{ label: string; value: string }> {
  if (!obj) return [];
  const rows: Array<{ label: string; value: string }> = [];
  for (const [key, value] of Object.entries(obj)) {
    if (
      key === "engineMessages" ||
      key === "engineKey" ||
      key === "enginePassFail" ||
      key === "sieveResults"
    ) {
      continue;
    }
    const label = prefix ? `${prefix} / ${humanKey(key)}` : humanKey(key);
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      rows.push(...flattenEntries(value as Record<string, unknown>, label));
    } else if (Array.isArray(value)) {
      rows.push({ label, value: JSON.stringify(value) });
    } else if (typeof value === "boolean") {
      rows.push({ label, value: value ? "Yes" : "No" });
    } else if (value === null || value === undefined) {
      rows.push({ label, value: "—" });
    } else {
      rows.push({ label, value: String(value) });
    }
  }
  return rows;
}

function bufferFromPdf(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
}

function newDoc(info: PDFKit.DocumentInfo) {
  return new PDFDocument({
    size: "LETTER",
    bufferPages: true,
    autoFirstPage: true,
    margins: { top: MARGIN, bottom: 50, left: MARGIN, right: MARGIN },
    info,
  });
}

function brandHeaderColor(company: ReportCompany): string {
  const c = company.brandPrimaryColor?.trim();
  if (c && /^#([0-9a-fA-F]{6})$/.test(c)) return c.toUpperCase();
  return COLORS.navy;
}

function drawHeader(doc: PDFKit.PDFDocument, company: ReportCompany, subtitle: string) {
  const headerBg = brandHeaderColor(company);
  doc.save();
  doc.rect(0, 0, PAGE_WIDTH, 64).fill(headerBg);
  doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(15);
  doc.text(company.name, MARGIN, 18, { width: CONTENT_WIDTH - 90, lineBreak: false });
  doc.fillColor("#D1DDE9").font("Helvetica").fontSize(9);
  doc.text(subtitle, MARGIN, 40, { width: CONTENT_WIDTH - 90, lineBreak: false });

  const logoX = PAGE_WIDTH - MARGIN - 64;
  const logoY = 12;
  if (company.logoBuffer && company.logoBuffer.length > 0) {
    try {
      doc.image(company.logoBuffer, logoX, logoY, {
        fit: [64, 40],
        align: "center",
        valign: "center",
      });
    } catch {
      doc.rect(logoX, logoY, 64, 40).strokeColor("#7599BD").lineWidth(1).stroke();
      doc.fillColor("#A3BBD3").fontSize(8).text("LOGO", logoX, 26, {
        width: 64,
        align: "center",
        lineBreak: false,
      });
    }
  } else {
    doc.rect(logoX, logoY, 64, 40).strokeColor("#7599BD").lineWidth(1).stroke();
    doc.fillColor("#A3BBD3").fontSize(8).text("LOGO", logoX, 26, {
      width: 64,
      align: "center",
      lineBreak: false,
    });
  }
  doc.rect(0, 64, PAGE_WIDTH, 3).fill(COLORS.orange);
  doc.restore();
  doc.x = MARGIN;
  doc.y = 82;
}

function ensureSpace(doc: PDFKit.PDFDocument, needed: number) {
  if (doc.y + needed > CONTENT_BOTTOM) {
    doc.addPage();
    doc.x = MARGIN;
    doc.y = MARGIN;
  }
}

function heading(doc: PDFKit.PDFDocument, title: string) {
  ensureSpace(doc, 28);
  doc.moveDown(0.35);
  doc.fillColor(COLORS.navy).font("Helvetica-Bold").fontSize(11).text(title, { continued: false });
  const lineY = doc.y + 1;
  doc
    .moveTo(MARGIN, lineY)
    .lineTo(MARGIN + CONTENT_WIDTH, lineY)
    .strokeColor(COLORS.orange)
    .lineWidth(1.25)
    .stroke();
  doc.y = lineY + 8;
}

function kvTable(doc: PDFKit.PDFDocument, rows: Array<{ label: string; value: string }>) {
  const labelW = 170;
  const valueW = CONTENT_WIDTH - labelW - 12;
  for (const row of rows) {
    doc.font("Helvetica").fontSize(9);
    const lh = Math.ceil(doc.heightOfString(row.label, { width: labelW }));
    doc.font("Helvetica-Bold").fontSize(9);
    const vh = Math.ceil(doc.heightOfString(String(row.value), { width: valueW }));
    const h = Math.max(lh, vh, 12) + 10;
    ensureSpace(doc, h + 2);
    const y = doc.y;
    doc.save();
    doc.rect(MARGIN, y, CONTENT_WIDTH, h).fill("#F8FAFC");
    doc.rect(MARGIN, y, CONTENT_WIDTH, h).strokeColor(COLORS.lightGray).lineWidth(0.5).stroke();
    doc.restore();
    doc.fillColor(COLORS.gray).font("Helvetica").fontSize(9);
    doc.text(row.label, MARGIN + 6, y + 5, { width: labelW, lineBreak: false });
    doc.fillColor(COLORS.black).font("Helvetica-Bold").fontSize(9);
    doc.text(String(row.value), MARGIN + labelW + 8, y + 5, { width: valueW });
    doc.x = MARGIN;
    doc.y = y + h;
  }
}

function passFailBanner(doc: PDFKit.PDFDocument, passFail: string | null) {
  ensureSpace(doc, 40);
  const y = doc.y;
  const isPass = passFail === "PASS";
  const isFail = passFail === "FAIL";
  const bg = isPass ? "#ECFDF5" : isFail ? "#FEF2F2" : "#F1F5F9";
  const fg = isPass ? COLORS.pass : isFail ? COLORS.fail : COLORS.gray;
  doc.save();
  doc.rect(MARGIN, y, CONTENT_WIDTH, 30).fill(bg);
  doc.restore();
  doc.fillColor(fg).font("Helvetica-Bold").fontSize(13);
  doc.text(`RESULT: ${passFail || "N/A"}`, MARGIN, y + 8, {
    width: CONTENT_WIDTH,
    align: "center",
    lineBreak: false,
  });
  doc.x = MARGIN;
  doc.y = y + 38;
}

function signatures(doc: PDFKit.PDFDocument, result: ReportTestResult) {
  heading(doc, "Certification / Signatures");
  ensureSpace(doc, 88);
  const y = doc.y;
  const colW = (CONTENT_WIDTH - 16) / 2;

  doc.save();
  doc.rect(MARGIN, y, colW, 78).strokeColor(COLORS.lightGray).stroke();
  doc.rect(MARGIN + colW + 16, y, colW, 78).strokeColor(COLORS.lightGray).stroke();
  doc.restore();

  doc.fillColor(COLORS.gray).font("Helvetica").fontSize(8);
  doc.text("ENTERED BY", MARGIN + 8, y + 8, { lineBreak: false });
  doc.fillColor(COLORS.black).font("Helvetica-Bold").fontSize(10);
  doc.text(result.enteredBy.name, MARGIN + 8, y + 24, { width: colW - 16, lineBreak: false });
  doc.fillColor(COLORS.gray).font("Helvetica").fontSize(8);
  doc.text(result.enteredBy.role.replace(/_/g, " "), MARGIN + 8, y + 40, { lineBreak: false });
  doc.text(`Date: ${formatDate(result.enteredAt)}`, MARGIN + 8, y + 54, { lineBreak: false });

  const x2 = MARGIN + colW + 16;
  doc.fillColor(COLORS.gray).font("Helvetica").fontSize(8);
  doc.text("APPROVED BY", x2 + 8, y + 8, { lineBreak: false });
  doc.fillColor(COLORS.black).font("Helvetica-Bold").fontSize(10);
  doc.text(result.approvedBy?.name || "—", x2 + 8, y + 24, { width: colW - 16, lineBreak: false });
  doc.fillColor(COLORS.gray).font("Helvetica").fontSize(8);
  doc.text((result.approvedBy?.role || "—").replace(/_/g, " "), x2 + 8, y + 40, {
    lineBreak: false,
  });
  doc.text(`Date: ${formatDate(result.approvedAt)}`, x2 + 8, y + 54, { lineBreak: false });

  doc.x = MARGIN;
  doc.y = y + 86;
  ensureSpace(doc, 24);
  doc
    .fillColor(COLORS.gray)
    .font("Helvetica-Oblique")
    .fontSize(8)
    .text(
      "Official report generated from an approved, locked RoadTest Portal record. Not valid without approval signatures above.",
      { width: CONTENT_WIDTH }
    );
}

function writeResultSections(
  doc: PDFKit.PDFDocument,
  company: ReportCompany,
  project: ReportProject,
  result: ReportTestResult,
  withHeader: boolean
) {
  if (withHeader) {
    drawHeader(doc, company, "Material Testing & QC Report");
  } else {
    doc.x = MARGIN;
    doc.y = MARGIN;
  }

  heading(doc, "Project Information");
  kvTable(doc, [
    { label: "Road / Section", value: project.roadName },
    { label: "Contractor", value: project.contractorName },
    {
      label: "Project chainage",
      value: formatChainageRange(project.chainageFrom, project.chainageTo),
    },
  ]);

  heading(doc, "Test Identification");
  kvTable(doc, [
    { label: "Test type", value: result.testTypeName },
    {
      label: "Test chainage",
      value: formatChainageRange(result.chainageFrom, result.chainageTo),
    },
    { label: "Lane", value: result.lane },
    { label: "Workflow status", value: result.status.replace(/_/g, " ") },
    { label: "Record ID", value: result.id },
  ]);

  passFailBanner(doc, result.passFail);

  heading(doc, "Raw Inputs / Readings");
  const inputs = flattenEntries(result.rawInputs);
  kvTable(doc, inputs.length ? inputs : [{ label: "Inputs", value: "None recorded" }]);

  heading(doc, "Calculated Outputs");
  const outputs = flattenEntries(result.calculatedOutputs || undefined);
  kvTable(doc, outputs.length ? outputs : [{ label: "Outputs", value: "None recorded" }]);

  signatures(doc, result);
}

function finalizeFooters(doc: PDFKit.PDFDocument, companyName: string) {
  const range = doc.bufferedPageRange();
  // Capture count before footer draws — writing below the margin would
  // otherwise trigger PDFKit auto page-breaks and inflate page count.
  const pageCount = range.count;
  for (let i = 0; i < pageCount; i++) {
    doc.switchToPage(range.start + i);
    const page = doc.page;
    const prevBottom = page.margins.bottom;
    page.margins.bottom = 0;

    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor(COLORS.gray)
      .text(companyName, MARGIN, FOOTER_Y, {
        width: CONTENT_WIDTH / 2,
        lineBreak: false,
      });
    doc.text(`Page ${i + 1} of ${pageCount}`, MARGIN + CONTENT_WIDTH / 2, FOOTER_Y, {
      width: CONTENT_WIDTH / 2,
      align: "right",
      lineBreak: false,
    });

    page.margins.bottom = prevBottom;
  }
}

export async function generateSingleTestReportPdf(params: {
  company: ReportCompany;
  project: ReportProject;
  result: ReportTestResult;
}): Promise<Buffer> {
  const doc = newDoc({
    Title: `${params.result.testTypeName} Report`,
    Author: params.company.name,
    Subject: "RoadTest Portal approved test report",
  });
  const done = bufferFromPdf(doc);
  writeResultSections(doc, params.company, params.project, params.result, true);
  finalizeFooters(doc, params.company.name);
  doc.end();
  return done;
}

export async function generateFullProjectReportPdf(params: {
  company: ReportCompany;
  project: ReportProject;
  results: ReportTestResult[];
}): Promise<Buffer> {
  const doc = newDoc({
    Title: `Full Project Report — ${params.project.roadName}`,
    Author: params.company.name,
    Subject: "RoadTest Portal full project QC report",
  });
  const done = bufferFromPdf(doc);

  drawHeader(doc, params.company, "Full Project QC Report");
  doc
    .fillColor(brandHeaderColor(params.company))
    .font("Helvetica-Bold")
    .fontSize(18)
    .text("Project Summary Report");
  doc.moveDown(0.4);
  doc
    .fillColor(COLORS.gray)
    .font("Helvetica")
    .fontSize(10)
    .text(`Generated ${formatDate(new Date())}`);
  doc.moveDown(0.8);

  heading(doc, "Project");
  kvTable(doc, [
    { label: "Road / Section", value: params.project.roadName },
    { label: "Contractor", value: params.project.contractorName },
    {
      label: "Chainage",
      value: formatChainageRange(params.project.chainageFrom, params.project.chainageTo),
    },
    { label: "Company", value: params.company.name },
  ]);

  const passCount = params.results.filter((r) => r.passFail === "PASS").length;
  const failCount = params.results.filter((r) => r.passFail === "FAIL").length;

  heading(doc, "Pass / Fail Summary");
  kvTable(doc, [
    { label: "Approved results included", value: String(params.results.length) },
    { label: "PASS", value: String(passCount) },
    { label: "FAIL", value: String(failCount) },
  ]);

  heading(doc, "Contents");
  if (params.results.length === 0) {
    doc.fillColor(COLORS.gray).font("Helvetica").fontSize(10).text("No approved test results.");
  } else {
    for (let idx = 0; idx < params.results.length; idx++) {
      const r = params.results[idx];
      ensureSpace(doc, 14);
      doc
        .fillColor(COLORS.black)
        .font("Helvetica")
        .fontSize(9)
        .text(
          `${idx + 1}. ${r.testTypeName} — ${formatChainageRange(r.chainageFrom, r.chainageTo)} (${r.lane}) — ${r.passFail || "—"}`
        );
    }
  }

  for (const result of params.results) {
    doc.addPage();
    writeResultSections(doc, params.company, params.project, result, true);
  }

  finalizeFooters(doc, params.company.name);
  doc.end();
  return done;
}
