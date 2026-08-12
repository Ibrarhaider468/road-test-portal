import type { TestStage } from "@prisma/client";
import type { FormulaConfig } from "@/lib/calculationEngine";

export type TestCatalogEntry = {
  name: string;
  stage: TestStage;
  unit: string | null;
  secondaryUnit: string | null;
  isComposite: boolean;
  formulaConfig: FormulaConfig;
};

export const TEST_CATALOG: TestCatalogEntry[] = [
  {
    name: "Field Density / Degree of Compaction",
    stage: "SUBBASE_BASE",
    unit: "%",
    secondaryUnit: "g/cm³",
    isComposite: true,
    formulaConfig: {
      engineKey: "field_density_compaction",
      authority: "NHA / AASHTO T191",
      description: "Sand-cone field density vs laboratory Proctor MDD",
      isComposite: true,
      inputGroups: [
        {
          id: "proctor",
          label: "1. Laboratory Proctor",
          fields: [
            { key: "mdd", label: "Lab Proctor MDD", unit: "g/cm³", type: "number", required: true },
          ],
        },
        {
          id: "sand_cone",
          label: "2. Sand Cone",
          fields: [
            { key: "wetSoilMass", label: "Wet soil mass from hole", unit: "g", type: "number", required: true },
            { key: "holeVolume", label: "Hole volume", unit: "cm³", type: "number", required: true },
          ],
        },
        {
          id: "moisture",
          label: "3. Field Moisture",
          fields: [
            { key: "moisturePct", label: "Field moisture content", unit: "%", type: "number", required: true },
          ],
        },
      ],
      thresholds: { minDegreeOfCompactionPct: 95 },
    },
  },
  {
    name: "Relative Compaction (vs TMD)",
    stage: "ASPHALT_WEARING",
    unit: "%",
    secondaryUnit: "g/cm³",
    isComposite: true,
    formulaConfig: {
      engineKey: "relative_compaction_tmd",
      authority: "NHA / AASHTO T166 + T209",
      description: "Asphalt core bulk density vs Theoretical Maximum Density",
      isComposite: true,
      inputGroups: [
        {
          id: "core",
          label: "1. Core Masses",
          fields: [
            { key: "massInAir", label: "Mass in air", unit: "g", type: "number", required: true },
            { key: "massInWater", label: "Mass in water", unit: "g", type: "number", required: true },
            { key: "ssdMass", label: "SSD mass", unit: "g", type: "number", required: true },
          ],
        },
        {
          id: "tmd",
          label: "2. Rice Test / TMD",
          fields: [
            { key: "tmd", label: "Theoretical Maximum Density (TMD)", unit: "g/cm³", type: "number", required: true },
          ],
        },
      ],
      thresholds: { relativeCompactionRangePct: { min: 92, max: 100 } },
    },
  },
  {
    name: "CBR Test",
    stage: "SUBGRADE",
    unit: "%",
    secondaryUnit: null,
    isComposite: true,
    formulaConfig: {
      engineKey: "cbr",
      authority: "NHA / AASHTO T193",
      description: "California Bearing Ratio at 2.5 mm and 5.0 mm penetration",
      isComposite: true,
      inputGroups: [
        {
          id: "loads",
          label: "1. Test Loads",
          fields: [
            { key: "loadAt2_5mm", label: "Load at 2.5 mm", unit: "kN", type: "number", required: true },
            { key: "loadAt5_0mm", label: "Load at 5.0 mm", unit: "kN", type: "number", required: true },
          ],
        },
        {
          id: "standards",
          label: "2. Standard Loads",
          fields: [
            {
              key: "standardLoad2_5mm",
              label: "Standard load at 2.5 mm",
              unit: "kN",
              type: "number",
              required: true,
              default: 13.2,
            },
            {
              key: "standardLoad5_0mm",
              label: "Standard load at 5.0 mm",
              unit: "kN",
              type: "number",
              required: true,
              default: 20.0,
            },
          ],
        },
      ],
      thresholds: { designCbrPct: 8 },
    },
  },
  {
    name: "Marshall Mix Design",
    stage: "ASPHALT_WEARING",
    unit: "%",
    secondaryUnit: null,
    isComposite: true,
    formulaConfig: {
      engineKey: "marshall_mix_design",
      authority: "NHA / Asphalt Institute",
      description: "Air voids, VMA, VFA and JMF bitumen tolerance",
      isComposite: true,
      inputGroups: [
        {
          id: "gravities",
          label: "1. Specific Gravities",
          fields: [
            {
              key: "aggregateSpecificGravity",
              label: "Aggregate bulk SG (Gsb)",
              type: "number",
              required: true,
            },
            {
              key: "bulkSpecificGravity",
              label: "Mix bulk SG (Gmb)",
              type: "number",
              required: true,
            },
            { key: "tmd", label: "TMD / Gmm (Rice)", type: "number", required: true },
          ],
        },
        {
          id: "bitumen",
          label: "2. Bitumen Content",
          fields: [
            {
              key: "bitumenContentPct",
              label: "Bitumen extraction %",
              unit: "%",
              type: "number",
              required: true,
            },
            {
              key: "designBitumenPct",
              label: "Job Mix Formula bitumen %",
              unit: "%",
              type: "number",
              required: true,
            },
          ],
        },
      ],
      thresholds: {
        bitumenTolerancePct: 0.3,
        airVoidsRangePct: { min: 3, max: 5 },
        vmaMinPct: 14,
        vfaRangePct: { min: 65, max: 75 },
      },
    },
  },
  {
    name: "Sieve Analysis / Gradation",
    stage: "SUBBASE_BASE",
    unit: "%",
    secondaryUnit: null,
    isComposite: false,
    formulaConfig: {
      engineKey: "sieve_gradation",
      authority: "ASTM C136 / AASHTO T27",
      description: "Percent passing checked against gradation envelope",
      isComposite: false,
      inputGroups: [
        {
          id: "sample",
          label: "Sample & Retained Masses",
          fields: [
            {
              key: "totalSampleMass",
              label: "Total dry sample mass",
              unit: "g",
              type: "number",
              required: true,
            },
            {
              key: "retainedMassBySieve",
              label: "Mass retained per sieve",
              unit: "g",
              type: "sieve_map",
              required: true,
              sievesMm: [37.5, 25, 19, 12.5, 9.5, 4.75, 2.36, 0.425, 0.075],
            },
          ],
        },
      ],
      thresholds: {
        gradationEnvelope: [
          { sieveMm: 37.5, minPassing: 100, maxPassing: 100 },
          { sieveMm: 25, minPassing: 95, maxPassing: 100 },
          { sieveMm: 19, minPassing: 80, maxPassing: 100 },
          { sieveMm: 12.5, minPassing: 60, maxPassing: 90 },
          { sieveMm: 9.5, minPassing: 50, maxPassing: 80 },
          { sieveMm: 4.75, minPassing: 35, maxPassing: 65 },
          { sieveMm: 2.36, minPassing: 20, maxPassing: 50 },
          { sieveMm: 0.425, minPassing: 8, maxPassing: 30 },
          { sieveMm: 0.075, minPassing: 2, maxPassing: 12 },
        ],
      },
    },
  },
  {
    name: "Slump Test",
    stage: "CONCRETE_WORKS",
    unit: "mm",
    secondaryUnit: null,
    isComposite: false,
    formulaConfig: {
      engineKey: "slump",
      authority: "ASTM C143",
      description: "Fresh concrete workability by slump",
      isComposite: false,
      inputGroups: [
        {
          id: "slump",
          label: "Slump Measurement",
          fields: [
            { key: "slumpMm", label: "Measured slump", unit: "mm", type: "number", required: true },
          ],
        },
      ],
      thresholds: { slumpRangeMm: { min: 25, max: 100 } },
    },
  },
  {
    name: "Cube/Cylinder Compressive Strength",
    stage: "CONCRETE_WORKS",
    unit: "MPa",
    secondaryUnit: null,
    isComposite: false,
    formulaConfig: {
      engineKey: "compressive_strength",
      authority: "ASTM C39 / BS EN 12390-3",
      description: "Compressive strength vs design grade",
      isComposite: false,
      inputGroups: [
        {
          id: "specimen",
          label: "Specimen & Load",
          fields: [
            {
              key: "failureLoadKN",
              label: "Failure load",
              unit: "kN",
              type: "number",
              required: true,
            },
            {
              key: "crossSectionMm2",
              label: "Loaded area",
              unit: "mm²",
              type: "number",
              required: true,
              default: 22500,
            },
            {
              key: "designFckMPa",
              label: "Design strength fck",
              unit: "MPa",
              type: "number",
              required: true,
            },
          ],
        },
      ],
      thresholds: { designFckMPa: 25 },
    },
  },
  {
    name: "Los Angeles Abrasion",
    stage: "SUBBASE_BASE",
    unit: "%",
    secondaryUnit: null,
    isComposite: false,
    formulaConfig: {
      engineKey: "los_angeles_abrasion",
      authority: "AASHTO T96 / ASTM C131",
      description: "Aggregate abrasion wear loss",
      isComposite: false,
      inputGroups: [
        {
          id: "masses",
          label: "Sample Masses",
          fields: [
            {
              key: "originalMass",
              label: "Original mass",
              unit: "g",
              type: "number",
              required: true,
            },
            { key: "finalMass", label: "Final mass after test", unit: "g", type: "number", required: true },
          ],
        },
      ],
      thresholds: { maxWearLossPct: 40 },
    },
  },
  {
    name: "Marshall Stability & Flow",
    stage: "ASPHALT_WEARING",
    unit: "kN",
    secondaryUnit: "mm",
    isComposite: false,
    formulaConfig: {
      engineKey: "marshall_stability_flow",
      authority: "ASTM D6927 / AASHTO T245",
      description: "Marshall stability and flow limits",
      isComposite: false,
      inputGroups: [
        {
          id: "marshall",
          label: "Stability & Flow",
          fields: [
            {
              key: "stabilityKN",
              label: "Corrected stability",
              unit: "kN",
              type: "number",
              required: true,
            },
            { key: "flowMm", label: "Flow", unit: "mm", type: "number", required: true },
          ],
        },
      ],
      thresholds: {
        minStabilityKN: 8,
        flowRangeMm: { min: 2, max: 4 },
      },
    },
  },
];
