import { PrismaClient, SubscriptionPlan, UserRole, ProjectStatus, TestStage } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const DEMO_PASSWORD = "Password123!";

async function main() {
  console.log("Seeding RoadTest Portal demo data...");

  // Idempotent re-seed: wipe demo tenant by email domain marker
  await prisma.auditLog.deleteMany({
    where: { company: { name: "PakRoad Materials Lab" } },
  });
  await prisma.attachment.deleteMany({
    where: { company: { name: "PakRoad Materials Lab" } },
  });
  await prisma.testResult.deleteMany({
    where: { company: { name: "PakRoad Materials Lab" } },
  });
  await prisma.testType.deleteMany({
    where: { company: { name: "PakRoad Materials Lab" } },
  });
  await prisma.project.deleteMany({
    where: { company: { name: "PakRoad Materials Lab" } },
  });
  await prisma.user.deleteMany({
    where: { company: { name: "PakRoad Materials Lab" } },
  });
  await prisma.company.deleteMany({
    where: { name: "PakRoad Materials Lab" },
  });

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);

  const company = await prisma.company.create({
    data: {
      name: "PakRoad Materials Lab",
      logoUrl: "https://cdn.example.com/pakroad-logo.png",
      subscriptionPlan: SubscriptionPlan.PROFESSIONAL,
    },
  });

  const [admin, pm, engineer, technician] = await Promise.all([
    prisma.user.create({
      data: {
        companyId: company.id,
        name: "Ayesha Khan",
        email: "admin@pakroad.demo",
        passwordHash,
        role: UserRole.ADMIN,
      },
    }),
    prisma.user.create({
      data: {
        companyId: company.id,
        name: "Bilal Ahmed",
        email: "pm@pakroad.demo",
        passwordHash,
        role: UserRole.PROJECT_MANAGER,
      },
    }),
    prisma.user.create({
      data: {
        companyId: company.id,
        name: "Sara Malik",
        email: "engineer@pakroad.demo",
        passwordHash,
        role: UserRole.SITE_ENGINEER,
      },
    }),
    prisma.user.create({
      data: {
        companyId: company.id,
        name: "Usman Raza",
        email: "labtech@pakroad.demo",
        passwordHash,
        role: UserRole.LAB_TECHNICIAN,
      },
    }),
  ]);

  const project = await prisma.project.create({
    data: {
      companyId: company.id,
      roadName: "N-5 National Highway — Lahore Bypass Section",
      contractorName: "Frontier Construction Co.",
      chainageFrom: "12+000",
      chainageTo: "18+500",
      status: ProjectStatus.ACTIVE,
    },
  });

  const testTypeDefs = [
    {
      name: "Proctor Compaction",
      stage: TestStage.SUBGRADE,
      unit: "g/cm³",
      secondaryUnit: "%",
      isComposite: true,
      formulaConfig: {
        authority: "NHA / AASHTO T99 / T180",
        description: "Standard/Modified Proctor — MDD and OMC determination",
        inputs: [
          { key: "moldVolumeCm3", label: "Mold volume", unit: "cm³", required: true },
          { key: "wetSoilMassG", label: "Wet soil mass", unit: "g", required: true },
          { key: "drySoilMassG", label: "Dry soil mass", unit: "g", required: true },
          { key: "waterContentPct", label: "Water content", unit: "%", required: true },
          { key: "method", label: "Method", type: "enum", options: ["STANDARD", "MODIFIED"], required: true },
        ],
        calculations: [
          {
            key: "dryDensity",
            formula: "wetSoilMassG / moldVolumeCm3 / (1 + waterContentPct/100)",
            unit: "g/cm³",
          },
          { key: "mdd", label: "Maximum Dry Density", from: "curvePeak", unit: "g/cm³" },
          { key: "omc", label: "Optimum Moisture Content", from: "curvePeak", unit: "%" },
        ],
        thresholds: {
          minPointsOnCurve: 4,
          compactionEnergyNote: "STANDARD=AASHTO T99, MODIFIED=AASHTO T180",
        },
        passFail: null,
      },
    },
    {
      name: "CBR Test",
      stage: TestStage.SUBGRADE,
      unit: "%",
      secondaryUnit: null,
      isComposite: false,
      formulaConfig: {
        authority: "NHA / AASHTO T193",
        description: "California Bearing Ratio at 2.5 mm and 5.0 mm penetration",
        inputs: [
          { key: "loadAt2_5mmKN", label: "Load at 2.5 mm", unit: "kN", required: true },
          { key: "loadAt5_0mmKN", label: "Load at 5.0 mm", unit: "kN", required: true },
          { key: "soakDays", label: "Soak period", unit: "days", default: 4 },
          { key: "standardLoad2_5mmKN", label: "Standard load 2.5 mm", unit: "kN", default: 13.2 },
          { key: "standardLoad5_0mmKN", label: "Standard load 5.0 mm", unit: "kN", default: 20.0 },
        ],
        calculations: [
          { key: "cbr2_5", formula: "(loadAt2_5mmKN / standardLoad2_5mmKN) * 100", unit: "%" },
          { key: "cbr5_0", formula: "(loadAt5_0mmKN / standardLoad5_0mmKN) * 100", unit: "%" },
          { key: "cbrReported", formula: "max(cbr2_5, cbr5_0)", unit: "%" },
        ],
        thresholds: {
          subgradeMinPct: 5,
          subbaseMinPct: 30,
          baseMinPct: 80,
        },
        passFail: {
          field: "cbrReported",
          operator: ">=",
          valueFromProjectSpec: "minCbrPct",
          defaultMin: 5,
        },
      },
    },
    {
      name: "Field Density Test (Sand Cone)",
      stage: TestStage.SUBBASE_BASE,
      unit: "g/cm³",
      secondaryUnit: "%",
      isComposite: true,
      formulaConfig: {
        authority: "AASHTO T191 / ASTM D1556",
        description: "In-situ density by sand cone; compare to Proctor MDD",
        inputs: [
          { key: "sandConeCalibrationGPerCm3", label: "Sand bulk density", unit: "g/cm³", required: true },
          { key: "sandUsedG", label: "Sand used to fill hole", unit: "g", required: true },
          { key: "wetSoilFromHoleG", label: "Wet soil excavated", unit: "g", required: true },
          { key: "waterContentPct", label: "Field moisture", unit: "%", required: true },
          { key: "mddGPerCm3", label: "Lab MDD (Proctor)", unit: "g/cm³", required: true },
        ],
        calculations: [
          { key: "holeVolumeCm3", formula: "sandUsedG / sandConeCalibrationGPerCm3", unit: "cm³" },
          { key: "wetDensity", formula: "wetSoilFromHoleG / holeVolumeCm3", unit: "g/cm³" },
          {
            key: "dryDensity",
            formula: "wetDensity / (1 + waterContentPct/100)",
            unit: "g/cm³",
          },
          { key: "relativeCompactionPct", formula: "(dryDensity / mddGPerCm3) * 100", unit: "%" },
        ],
        thresholds: {
          minRelativeCompactionPct: 95,
          embankmentMinPct: 93,
        },
        passFail: {
          field: "relativeCompactionPct",
          operator: ">=",
          defaultMin: 95,
        },
      },
    },
    {
      name: "Sieve Analysis / Gradation",
      stage: TestStage.SUBBASE_BASE,
      unit: "%",
      secondaryUnit: null,
      isComposite: true,
      formulaConfig: {
        authority: "ASTM C136 / AASHTO T27",
        description: "Particle size distribution; compare to project envelope",
        inputs: [
          { key: "totalSampleMassG", label: "Total dry sample mass", unit: "g", required: true },
          {
            key: "retainedMassBySieveG",
            label: "Mass retained per sieve",
            type: "map",
            sievesMm: [37.5, 25, 19, 12.5, 9.5, 4.75, 2.36, 0.425, 0.075],
            required: true,
          },
        ],
        calculations: [
          { key: "percentPassing", formula: "100 - cumulativePercentRetained", unit: "%" },
          { key: "finenessModulus", formula: "sum(cumulativePercentRetainedStandard) / 100" },
        ],
        thresholds: {
          envelope: "projectSpec.gradationEnvelope",
          maxDeviationPct: 0,
        },
        passFail: {
          field: "withinEnvelope",
          operator: "==",
          value: true,
        },
      },
    },
    {
      name: "Marshall Stability & Flow",
      stage: TestStage.ASPHALT_WEARING,
      unit: "kN",
      secondaryUnit: "mm",
      isComposite: true,
      formulaConfig: {
        authority: "ASTM D6927 / AASHTO T245 / NHA",
        description: "Marshall stability and flow for hot-mix asphalt",
        inputs: [
          { key: "stabilityKN", label: "Corrected stability", unit: "kN", required: true },
          { key: "flowMm", label: "Flow", unit: "mm", required: true },
          { key: "bulkSpecificGravity", label: "Gmb", required: true },
          { key: "maxSpecificGravity", label: "Gmm", required: true },
          { key: "bitumenContentPct", label: "Bitumen content", unit: "%", required: true },
        ],
        calculations: [
          {
            key: "airVoidsPct",
            formula: "(1 - bulkSpecificGravity / maxSpecificGravity) * 100",
            unit: "%",
          },
          { key: "stabilityFlowRatio", formula: "stabilityKN / flowMm" },
        ],
        thresholds: {
          minStabilityKN: 8.0,
          flowMinMm: 2.0,
          flowMaxMm: 4.0,
          airVoidsMinPct: 3.0,
          airVoidsMaxPct: 5.0,
        },
        passFail: {
          allOf: [
            { field: "stabilityKN", operator: ">=", defaultMin: 8.0 },
            { field: "flowMm", operator: "between", min: 2.0, max: 4.0 },
            { field: "airVoidsPct", operator: "between", min: 3.0, max: 5.0 },
          ],
        },
      },
    },
    {
      name: "Bitumen Extraction",
      stage: TestStage.ASPHALT_WEARING,
      unit: "%",
      secondaryUnit: null,
      isComposite: false,
      formulaConfig: {
        authority: "ASTM D2172 / AASHTO T164",
        description: "Bitumen content by centrifuge / solvent extraction",
        inputs: [
          { key: "sampleMassG", label: "Sample mass before extraction", unit: "g", required: true },
          { key: "aggregateMassAfterG", label: "Aggregate mass after extraction", unit: "g", required: true },
          { key: "mineralMatterInExtractG", label: "Mineral matter in extract", unit: "g", default: 0 },
          { key: "designBitumenPct", label: "Job-mix design bitumen", unit: "%", required: true },
        ],
        calculations: [
          {
            key: "bitumenContentPct",
            formula:
              "((sampleMassG - (aggregateMassAfterG + mineralMatterInExtractG)) / sampleMassG) * 100",
            unit: "%",
          },
          {
            key: "deviationFromDesignPct",
            formula: "bitumenContentPct - designBitumenPct",
            unit: "%",
          },
        ],
        thresholds: {
          tolerancePct: 0.3,
        },
        passFail: {
          field: "abs(deviationFromDesignPct)",
          operator: "<=",
          defaultMax: 0.3,
        },
      },
    },
    {
      name: "Core Cutting",
      stage: TestStage.ASPHALT_WEARING,
      unit: "mm",
      secondaryUnit: "g/cm³",
      isComposite: true,
      formulaConfig: {
        authority: "ASTM D5361 / NHA",
        description: "Asphalt core thickness and bulk density",
        inputs: [
          { key: "coreDiameterMm", label: "Core diameter", unit: "mm", required: true },
          { key: "coreThicknessMm", label: "Core thickness", unit: "mm", required: true },
          { key: "coreMassInAirG", label: "Mass in air", unit: "g", required: true },
          { key: "coreMassInWaterG", label: "Mass in water", unit: "g", required: true },
          { key: "designThicknessMm", label: "Design layer thickness", unit: "mm", required: true },
          { key: "gmm", label: "Gmm (max theoretical)", required: true },
        ],
        calculations: [
          {
            key: "bulkDensity",
            formula: "coreMassInAirG / (coreMassInAirG - coreMassInWaterG)",
            unit: "g/cm³",
          },
          { key: "airVoidsPct", formula: "(1 - bulkDensity / gmm) * 100", unit: "%" },
          {
            key: "thicknessDeviationMm",
            formula: "coreThicknessMm - designThicknessMm",
            unit: "mm",
          },
        ],
        thresholds: {
          thicknessToleranceMm: 5,
          airVoidsMinPct: 3,
          airVoidsMaxPct: 8,
        },
        passFail: {
          allOf: [
            { field: "abs(thicknessDeviationMm)", operator: "<=", defaultMax: 5 },
            { field: "airVoidsPct", operator: "between", min: 3, max: 8 },
          ],
        },
      },
    },
    {
      name: "Relative Compaction (vs TMD)",
      stage: TestStage.ASPHALT_WEARING,
      unit: "%",
      secondaryUnit: null,
      isComposite: false,
      formulaConfig: {
        authority: "NHA / AASHTO T166 + T209",
        description: "Field compaction relative to theoretical maximum density (Gmm)",
        inputs: [
          { key: "fieldBulkDensity", label: "Field Gmb / bulk density", unit: "g/cm³", required: true },
          { key: "tmdGmm", label: "Theoretical Max Density (Gmm)", unit: "g/cm³", required: true },
        ],
        calculations: [
          {
            key: "relativeCompactionPct",
            formula: "(fieldBulkDensity / tmdGmm) * 100",
            unit: "%",
          },
          { key: "airVoidsPct", formula: "100 - relativeCompactionPct", unit: "%" },
        ],
        thresholds: {
          wearingCourseMinPct: 97,
          binderCourseMinPct: 96,
        },
        passFail: {
          field: "relativeCompactionPct",
          operator: ">=",
          defaultMin: 97,
        },
      },
    },
    {
      name: "Slump Test",
      stage: TestStage.CONCRETE_WORKS,
      unit: "mm",
      secondaryUnit: null,
      isComposite: false,
      formulaConfig: {
        authority: "ASTM C143 / BS EN 12350-2",
        description: "Workability of fresh concrete by slump",
        inputs: [
          { key: "slumpMm", label: "Measured slump", unit: "mm", required: true },
          { key: "targetSlumpMm", label: "Specified target slump", unit: "mm", required: true },
          { key: "toleranceMm", label: "Allowed tolerance", unit: "mm", default: 25 },
          {
            key: "slumpType",
            label: "Slump shape",
            type: "enum",
            options: ["TRUE", "SHEAR", "COLLAPSE"],
            required: true,
          },
        ],
        calculations: [
          { key: "deviationMm", formula: "slumpMm - targetSlumpMm", unit: "mm" },
        ],
        thresholds: {
          rejectOnCollapse: true,
        },
        passFail: {
          allOf: [
            { field: "slumpType", operator: "!=", value: "COLLAPSE" },
            { field: "abs(deviationMm)", operator: "<=", valueFromInput: "toleranceMm" },
          ],
        },
      },
    },
    {
      name: "Cube/Cylinder Compressive Strength",
      stage: TestStage.CONCRETE_WORKS,
      unit: "MPa",
      secondaryUnit: null,
      isComposite: true,
      formulaConfig: {
        authority: "ASTM C39 / BS EN 12390-3",
        description: "Compressive strength of concrete cubes or cylinders",
        inputs: [
          {
            key: "specimenType",
            label: "Specimen",
            type: "enum",
            options: ["CUBE_150", "CYLINDER_150x300"],
            required: true,
          },
          { key: "failureLoadKN", label: "Failure load", unit: "kN", required: true },
          { key: "ageDays", label: "Age at test", unit: "days", required: true },
          { key: "designFckMPa", label: "Design characteristic strength fck", unit: "MPa", required: true },
          { key: "crossSectionMm2", label: "Loaded area", unit: "mm²", default: 22500 },
        ],
        calculations: [
          {
            key: "compressiveStrengthMPa",
            formula: "(failureLoadKN * 1000) / crossSectionMm2",
            unit: "MPa",
          },
          {
            key: "percentOfDesign",
            formula: "(compressiveStrengthMPa / designFckMPa) * 100",
            unit: "%",
          },
        ],
        thresholds: {
          day7MinPercentOfFck: 65,
          day28MinPercentOfFck: 100,
        },
        passFail: {
          field: "compressiveStrengthMPa",
          operator: ">=",
          valueFromInput: "designFckMPa",
          ageAware: true,
        },
      },
    },
  ] as const;

  const createdTypes = [];
  for (const def of testTypeDefs) {
    const created = await prisma.testType.create({
      data: {
        companyId: company.id,
        name: def.name,
        stage: def.stage,
        unit: def.unit,
        secondaryUnit: def.secondaryUnit,
        isComposite: def.isComposite,
        formulaConfig: def.formulaConfig,
      },
    });
    createdTypes.push(created);
  }

  await prisma.auditLog.create({
    data: {
      companyId: company.id,
      userId: admin.id,
      action: "SEED_DEMO_DATA",
      entityType: "Company",
      entityId: company.id,
      details: {
        usersCreated: 4,
        projectsCreated: 1,
        testTypesCreated: createdTypes.length,
        note: "Initial Phase 1 schema seed",
      },
    },
  });

  console.log("--- Seed complete ---");
  console.log(`Company:     ${company.name} (${company.id})`);
  console.log(`Users:       ${admin.email}, ${pm.email}, ${engineer.email}, ${technician.email}`);
  console.log(`Password:    ${DEMO_PASSWORD}`);
  console.log(`Project:     ${project.roadName}`);
  console.log(`Test types:  ${createdTypes.length}`);
  createdTypes.forEach((t, i) => console.log(`  ${i + 1}. ${t.name} [${t.stage}]`));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
