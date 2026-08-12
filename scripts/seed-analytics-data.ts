/**
 * Seed varied scored test results for dashboard/analytics charts.
 * Usage: npx tsx scripts/seed-analytics-data.ts
 */
import { PrismaClient } from "@prisma/client";
import { runCalculation, type FormulaConfig } from "../lib/calculationEngine";

const prisma = new PrismaClient();

function daysAgo(n: number): Date {
  const d = new Date();
  d.setHours(10, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d;
}

async function main() {
  const company = await prisma.company.findFirst({
    where: { name: "PakRoad Materials Lab" },
  });
  if (!company) throw new Error("Demo company not found — run prisma:seed first");

  const project = await prisma.project.findFirst({
    where: { companyId: company.id, status: "ACTIVE" },
  });
  if (!project) throw new Error("No active project");

  const tech = await prisma.user.findFirst({
    where: { companyId: company.id, email: "labtech@pakroad.demo" },
  });
  const engineer = await prisma.user.findFirst({
    where: { companyId: company.id, email: "engineer@pakroad.demo" },
  });
  if (!tech || !engineer) throw new Error("Demo users missing");

  const types = await prisma.testType.findMany({
    where: { companyId: company.id },
  });

  const byEngine = new Map<string, (typeof types)[0]>();
  for (const t of types) {
    const cfg = t.formulaConfig as FormulaConfig | null;
    if (cfg?.engineKey) byEngine.set(cfg.engineKey, t);
  }

  const slump = byEngine.get("slump");
  const la = byEngine.get("los_angeles_abrasion");
  const strength = byEngine.get("compressive_strength");
  if (!slump) throw new Error("Slump test type missing — run sync:test-catalog");

  // Clear prior analytics seed markers
  await prisma.auditLog.deleteMany({
    where: {
      companyId: company.id,
      action: "SEED_ANALYTICS_DATA",
    },
  });
  await prisma.testResult.deleteMany({
    where: {
      companyId: company.id,
      projectId: project.id,
      // keep only wipe results we tag via a detail in audit — simpler: wipe all and recreate charts set
    },
  });
  await prisma.auditLog.deleteMany({
    where: {
      companyId: company.id,
      action: {
        in: [
          "TEST_RESULT_CREATED",
          "TEST_RESULT_APPROVED",
          "TEST_RESULT_REJECTED",
          "TEST_RESULT_RESUBMITTED",
          "TEST_REPORT_GENERATED",
          "PROJECT_FULL_REPORT_GENERATED",
        ],
      },
    },
  });

  type Spec = {
    testTypeId: string;
    config: FormulaConfig;
    rawInputs: Record<string, unknown>;
    chainageFrom: string;
    chainageTo: string;
    lane: "LEFT" | "RIGHT" | "CENTER";
    daysAgo: number;
    approve: boolean;
  };

  const specs: Spec[] = [];

  const slumpCfg = slump.formulaConfig as FormulaConfig;
  const chainages = [
    ["12+200", "12+225"],
    ["13+000", "13+025"],
    ["14+100", "14+125"],
    ["15+500", "15+520"],
    ["16+800", "16+825"],
    ["17+200", "17+230"],
    ["18+000", "18+020"],
  ] as const;
  const lanes: Array<"LEFT" | "RIGHT" | "CENTER"> = ["LEFT", "CENTER", "RIGHT"];

  // Mix of pass (60) and fail (10) slumps across recent days
  chainages.forEach(([from, to], i) => {
    specs.push({
      testTypeId: slump.id,
      config: slumpCfg,
      rawInputs: { slumpMm: i % 3 === 0 ? 10 : 55 + (i % 4) * 5 },
      chainageFrom: from,
      chainageTo: to,
      lane: lanes[i % 3],
      daysAgo: i * 4 + 1,
      approve: true,
    });
  });

  if (la) {
    const cfg = la.formulaConfig as FormulaConfig;
    specs.push(
      {
        testTypeId: la.id,
        config: cfg,
        rawInputs: { originalMass: 5000, finalMass: 4200 },
        chainageFrom: "13+500",
        chainageTo: "13+520",
        lane: "LEFT",
        daysAgo: 12,
        approve: true,
      },
      {
        testTypeId: la.id,
        config: cfg,
        rawInputs: { originalMass: 5000, finalMass: 3000 },
        chainageFrom: "16+000",
        chainageTo: "16+020",
        lane: "RIGHT",
        daysAgo: 5,
        approve: true,
      }
    );
  }

  if (strength) {
    const cfg = strength.formulaConfig as FormulaConfig;
    specs.push(
      {
        testTypeId: strength.id,
        config: cfg,
        rawInputs: { failureLoadKN: 700, crossSectionMm2: 22500, designFckMPa: 25 },
        chainageFrom: "14+800",
        chainageTo: "14+820",
        lane: "CENTER",
        daysAgo: 8,
        approve: true,
      },
      {
        testTypeId: strength.id,
        config: cfg,
        rawInputs: { failureLoadKN: 400, crossSectionMm2: 22500, designFckMPa: 25 },
        chainageFrom: "17+800",
        chainageTo: "17+820",
        lane: "LEFT",
        daysAgo: 2,
        approve: true,
      }
    );
  }

  let created = 0;
  for (const spec of specs) {
    const calc = runCalculation(spec.rawInputs, spec.config);
    const enteredAt = daysAgo(spec.daysAgo);
    const result = await prisma.testResult.create({
      data: {
        companyId: company.id,
        projectId: project.id,
        testTypeId: spec.testTypeId,
        chainageFrom: spec.chainageFrom,
        chainageTo: spec.chainageTo,
        lane: spec.lane,
        rawInputs: spec.rawInputs,
        calculatedOutputs: {
          ...calc.calculatedOutputs,
          enginePassFail: calc.status,
          engineMessages: calc.messages,
          engineKey: spec.config.engineKey,
        },
        status: spec.approve ? "APPROVED" : "PENDING_REVIEW",
        locked: spec.approve,
        enteredByUserId: tech.id,
        approvedByUserId: spec.approve ? engineer.id : null,
        enteredAt,
        approvedAt: spec.approve ? new Date(enteredAt.getTime() + 3600_000) : null,
      },
    });

    await prisma.auditLog.create({
      data: {
        companyId: company.id,
        userId: tech.id,
        action: "TEST_RESULT_CREATED",
        entityType: "TestResult",
        entityId: result.id,
        timestamp: enteredAt,
        details: { seed: "analytics" },
      },
    });
    if (spec.approve) {
      await prisma.auditLog.create({
        data: {
          companyId: company.id,
          userId: engineer.id,
          action: "TEST_RESULT_APPROVED",
          entityType: "TestResult",
          entityId: result.id,
          timestamp: new Date(enteredAt.getTime() + 3600_000),
          details: { seed: "analytics" },
        },
      });
    }
    created += 1;
  }

  await prisma.auditLog.create({
    data: {
      companyId: company.id,
      userId: tech.id,
      action: "SEED_ANALYTICS_DATA",
      entityType: "Project",
      entityId: project.id,
      details: { created },
    },
  });

  console.log(`Seeded ${created} analytics test results on project ${project.roadName}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
