/**
 * Hand-verified reference cases for the calculation engine.
 * Expected values were computed manually from the Phase 4 formulas.
 *
 * Run: npx tsx scripts/verify-calculations.ts
 */
import {
  calcCbr,
  calcCompressiveStrength,
  calcFieldDensityCompaction,
  calcLosAngelesAbrasion,
  calcMarshallMixDesign,
  calcMarshallStabilityFlow,
  calcRelativeCompactionTmd,
  calcSieveGradation,
  calcSlump,
  type FormulaConfig,
} from "../lib/calculationEngine";

let passed = 0;
let failed = 0;

function approxEqual(a: number, b: number, tol = 0.02): boolean {
  return Math.abs(a - b) <= tol;
}

function check(name: string, cond: boolean, detail = "") {
  if (cond) {
    console.log(`PASS: ${name}`);
    passed += 1;
  } else {
    console.error(`FAIL: ${name} ${detail}`);
    failed += 1;
  }
}

function baseConfig(engineKey: string, thresholds: FormulaConfig["thresholds"]): FormulaConfig {
  return { engineKey, inputGroups: [], thresholds };
}

// ─── Field Density ───────────────────────────────────────────────────────────
// Case A (manual):
// Wet dens = 1850/1000 = 1.85
// Dry dens = 1.85 / 1.10 = 1.681818...
// Compaction = 1.681818/1.85 * 100 = 90.909...% → FAIL vs 95
{
  const r = calcFieldDensityCompaction(
    { mdd: 1.85, wetSoilMass: 1850, holeVolume: 1000, moisturePct: 10 },
    baseConfig("field_density_compaction", { minDegreeOfCompactionPct: 95 })
  );
  check("FD-A wet density", approxEqual(r.calculatedOutputs.fieldWetDensity as number, 1.85));
  check("FD-A dry density", approxEqual(r.calculatedOutputs.fieldDryDensity as number, 1.6818, 0.001));
  check(
    "FD-A compaction %",
    approxEqual(r.calculatedOutputs.degreeOfCompactionPct as number, 90.91, 0.05)
  );
  check("FD-A status FAIL", r.status === "FAIL");
}

// Case B (manual):
// Wet = 2000/1000 = 2.0; Dry = 2/1.08 = 1.851851...; Comp = 1.851851/1.8*100 = 102.880...% PASS
{
  const r = calcFieldDensityCompaction(
    { mdd: 1.8, wetSoilMass: 2000, holeVolume: 1000, moisturePct: 8 },
    baseConfig("field_density_compaction", { minDegreeOfCompactionPct: 95 })
  );
  check("FD-B compaction %", approxEqual(r.calculatedOutputs.degreeOfCompactionPct as number, 102.88, 0.05));
  check("FD-B status PASS", r.status === "PASS");
}

// Case C threshold edge: exactly 95% → PASS
// Dry = 1.71, MDD = 1.8 → 95%
// Dry = Wet/(1+w/100) = 1.71 → Wet = 1.71 * 1.1 = 1.881 for 10% moisture, mass=1881, vol=1000
{
  const r = calcFieldDensityCompaction(
    { mdd: 1.8, wetSoilMass: 1881, holeVolume: 1000, moisturePct: 10 },
    baseConfig("field_density_compaction", { minDegreeOfCompactionPct: 95 })
  );
  check("FD-C edge ~95%", approxEqual(r.calculatedOutputs.degreeOfCompactionPct as number, 95, 0.05));
  check("FD-C status PASS", r.status === "PASS");
}

// ─── Relative Compaction vs TMD ──────────────────────────────────────────────
// Manual:
// Vol = 1210 - 700 = 510; dens = 1200/510 = 2.352941; rel = 2.352941/2.45*100 = 96.038% PASS
{
  const r = calcRelativeCompactionTmd(
    { massInAir: 1200, massInWater: 700, ssdMass: 1210, tmd: 2.45 },
    baseConfig("relative_compaction_tmd", {
      relativeCompactionRangePct: { min: 92, max: 100 },
    })
  );
  check("RC-A bulk volume", approxEqual(r.calculatedOutputs.bulkVolume as number, 510));
  check("RC-A bulk density", approxEqual(r.calculatedOutputs.bulkDensity as number, 2.3529, 0.001));
  check("RC-A rel %", approxEqual(r.calculatedOutputs.relativeCompactionPct as number, 96.04, 0.05));
  check("RC-A PASS", r.status === "PASS");
}

// Manual FAIL low:
// Vol = 1005-550 = 455; dens = 1000/455 = 2.197802; rel = 2.197802/2.5*100 = 87.912% FAIL
{
  const r = calcRelativeCompactionTmd(
    { massInAir: 1000, massInWater: 550, ssdMass: 1005, tmd: 2.5 },
    baseConfig("relative_compaction_tmd", {
      relativeCompactionRangePct: { min: 92, max: 100 },
    })
  );
  check("RC-B rel %", approxEqual(r.calculatedOutputs.relativeCompactionPct as number, 87.91, 0.05));
  check("RC-B FAIL", r.status === "FAIL");
}

// Over-compaction FAIL (>100)
// Vol = 1010-500 = 510; dens = 1300/510 = 2.54902; rel = 2.54902/2.45*100 = 104.042% FAIL
{
  const r = calcRelativeCompactionTmd(
    { massInAir: 1300, massInWater: 500, ssdMass: 1010, tmd: 2.45 },
    baseConfig("relative_compaction_tmd", {
      relativeCompactionRangePct: { min: 92, max: 100 },
    })
  );
  check("RC-C overcompact FAIL", r.status === "FAIL");
}

// ─── CBR ─────────────────────────────────────────────────────────────────────
// load2.5=2.64 / 13.2 = 20%; load5=3/20 = 15%; governing=20
{
  const r = calcCbr(
    {
      loadAt2_5mm: 2.64,
      loadAt5_0mm: 3.0,
      standardLoad2_5mm: 13.2,
      standardLoad5_0mm: 20.0,
    },
    baseConfig("cbr", { designCbrPct: 8 })
  );
  check("CBR-A 2.5%", approxEqual(r.calculatedOutputs.cbr2_5Pct as number, 20));
  check("CBR-A 5.0%", approxEqual(r.calculatedOutputs.cbr5_0Pct as number, 15));
  check("CBR-A governing", approxEqual(r.calculatedOutputs.governingCbrPct as number, 20));
  check("CBR-A PASS", r.status === "PASS");
}

{
  const r = calcCbr(
    {
      loadAt2_5mm: 2.64,
      loadAt5_0mm: 3.0,
      standardLoad2_5mm: 13.2,
      standardLoad5_0mm: 20.0,
    },
    baseConfig("cbr", { designCbrPct: 25 })
  );
  check("CBR-B FAIL vs 25%", r.status === "FAIL");
}

// Governing from 5.0mm: 6/20=30%, 2.64/13.2=20% → 30 PASS vs 25
{
  const r = calcCbr(
    {
      loadAt2_5mm: 2.64,
      loadAt5_0mm: 6.0,
      standardLoad2_5mm: 13.2,
      standardLoad5_0mm: 20.0,
    },
    baseConfig("cbr", { designCbrPct: 25 })
  );
  check("CBR-C governing 30", approxEqual(r.calculatedOutputs.governingCbrPct as number, 30));
  check("CBR-C PASS", r.status === "PASS");
}

// ─── Marshall Mix Design ─────────────────────────────────────────────────────
// Gsb=2.65, Gmb=2.35, Pb=4.5, designPb=4.5, Gmm/TMD=2.45
// Air voids = (1 - 2.35/2.45)*100 = 4.0816...%
// VMA = 100 - (2.35 * 95.5 / 2.65) = 100 - 84.660377 = 15.3396...%
// VFA = (15.3396 - 4.0816)/15.3396 * 100 = 73.391...%
{
  const r = calcMarshallMixDesign(
    {
      aggregateSpecificGravity: 2.65,
      bulkSpecificGravity: 2.35,
      bitumenContentPct: 4.5,
      designBitumenPct: 4.5,
      tmd: 2.45,
    },
    baseConfig("marshall_mix_design", {
      bitumenTolerancePct: 0.3,
      airVoidsRangePct: { min: 3, max: 5 },
      vmaMinPct: 14,
      vfaRangePct: { min: 65, max: 75 },
    })
  );
  check("MM-A air voids", approxEqual(r.calculatedOutputs.airVoidsPct as number, 4.08, 0.05));
  check("MM-A VMA", approxEqual(r.calculatedOutputs.vmaPct as number, 15.34, 0.05));
  check("MM-A VFA", approxEqual(r.calculatedOutputs.vfaPct as number, 73.39, 0.1));
  check("MM-A PASS", r.status === "PASS");
}

// Bitumen 5.0 vs design 4.5 → deviation 0.5 > 0.3 FAIL
{
  const r = calcMarshallMixDesign(
    {
      aggregateSpecificGravity: 2.65,
      bulkSpecificGravity: 2.35,
      bitumenContentPct: 5.0,
      designBitumenPct: 4.5,
      tmd: 2.45,
    },
    baseConfig("marshall_mix_design", {
      bitumenTolerancePct: 0.3,
      airVoidsRangePct: { min: 3, max: 5 },
      vmaMinPct: 14,
      vfaRangePct: { min: 65, max: 75 },
    })
  );
  check("MM-B bitumen JMF FAIL", r.status === "FAIL" && r.calculatedOutputs.bitumenWithinJmf === false);
}

// ─── Sieve Gradation ─────────────────────────────────────────────────────────
// Total 1000g. Retained 37.5:0, 19:100, 4.75:300, 0.075:500 → cum 0,100,400,900
// Passing: 100%, 90%, 60%, 10%
{
  const r = calcSieveGradation(
    {
      totalSampleMass: 1000,
      retainedMassBySieve: { "37.5": 0, "19": 100, "4.75": 300, "0.075": 500 },
    },
    baseConfig("sieve_gradation", {
      gradationEnvelope: [
        { sieveMm: 37.5, minPassing: 100, maxPassing: 100 },
        { sieveMm: 19, minPassing: 85, maxPassing: 100 },
        { sieveMm: 4.75, minPassing: 50, maxPassing: 70 },
        { sieveMm: 0.075, minPassing: 5, maxPassing: 15 },
      ],
    })
  );
  const pp = r.calculatedOutputs.percentPassing as Record<string, number>;
  check("SV-A 19mm passing", approxEqual(pp["19"], 90));
  check("SV-A 4.75 passing", approxEqual(pp["4.75"], 60));
  check("SV-A PASS", r.status === "PASS");
}

{
  const r = calcSieveGradation(
    {
      totalSampleMass: 1000,
      retainedMassBySieve: { "37.5": 0, "19": 100, "4.75": 300, "0.075": 500 },
    },
    baseConfig("sieve_gradation", {
      gradationEnvelope: [
        { sieveMm: 37.5, minPassing: 100, maxPassing: 100 },
        { sieveMm: 19, minPassing: 95, maxPassing: 100 }, // 90% fails
        { sieveMm: 4.75, minPassing: 50, maxPassing: 70 },
        { sieveMm: 0.075, minPassing: 5, maxPassing: 15 },
      ],
    })
  );
  check("SV-B FAIL envelope", r.status === "FAIL");
}

// ─── Slump ───────────────────────────────────────────────────────────────────
{
  const r = calcSlump({ slumpMm: 75 }, baseConfig("slump", { slumpRangeMm: { min: 25, max: 100 } }));
  check("SL-A PASS", r.status === "PASS");
}
{
  const r = calcSlump({ slumpMm: 10 }, baseConfig("slump", { slumpRangeMm: { min: 25, max: 100 } }));
  check("SL-B FAIL", r.status === "FAIL");
}
{
  const r = calcSlump({ slumpMm: 100 }, baseConfig("slump", { slumpRangeMm: { min: 25, max: 100 } }));
  check("SL-C edge PASS", r.status === "PASS");
}

// ─── Compressive Strength ────────────────────────────────────────────────────
// 150mm cube area = 22500 mm2; load 900 kN → 900000/22500 = 40 MPa
{
  const r = calcCompressiveStrength(
    { failureLoadKN: 900, crossSectionMm2: 22500, designFckMPa: 30 },
    baseConfig("compressive_strength", { designFckMPa: 30 })
  );
  check("CS-A strength", approxEqual(r.calculatedOutputs.compressiveStrengthMPa as number, 40));
  check("CS-A PASS", r.status === "PASS");
}
{
  const r = calcCompressiveStrength(
    { failureLoadKN: 500, crossSectionMm2: 22500, designFckMPa: 30 },
    baseConfig("compressive_strength", { designFckMPa: 30 })
  );
  // 500000/22500 = 22.222... FAIL
  check("CS-B strength", approxEqual(r.calculatedOutputs.compressiveStrengthMPa as number, 22.22, 0.05));
  check("CS-B FAIL", r.status === "FAIL");
}

// ─── LA Abrasion ─────────────────────────────────────────────────────────────
// (5000-3500)/5000*100 = 30% PASS vs 40; 45% FAIL
{
  const r = calcLosAngelesAbrasion(
    { originalMass: 5000, finalMass: 3500 },
    baseConfig("los_angeles_abrasion", { maxWearLossPct: 40 })
  );
  check("LA-A wear", approxEqual(r.calculatedOutputs.wearLossPct as number, 30));
  check("LA-A PASS", r.status === "PASS");
}
{
  const r = calcLosAngelesAbrasion(
    { originalMass: 5000, finalMass: 2750 },
    baseConfig("los_angeles_abrasion", { maxWearLossPct: 40 })
  );
  check("LA-B wear", approxEqual(r.calculatedOutputs.wearLossPct as number, 45));
  check("LA-B FAIL", r.status === "FAIL");
}

// ─── Marshall Stability & Flow ───────────────────────────────────────────────
{
  const r = calcMarshallStabilityFlow(
    { stabilityKN: 9.5, flowMm: 3.0 },
    baseConfig("marshall_stability_flow", {
      minStabilityKN: 8,
      flowRangeMm: { min: 2, max: 4 },
    })
  );
  check("MS-A PASS", r.status === "PASS");
}
{
  const r = calcMarshallStabilityFlow(
    { stabilityKN: 7.0, flowMm: 3.0 },
    baseConfig("marshall_stability_flow", {
      minStabilityKN: 8,
      flowRangeMm: { min: 2, max: 4 },
    })
  );
  check("MS-B low stability FAIL", r.status === "FAIL");
}
{
  const r = calcMarshallStabilityFlow(
    { stabilityKN: 9.5, flowMm: 5.0 },
    baseConfig("marshall_stability_flow", {
      minStabilityKN: 8,
      flowRangeMm: { min: 2, max: 4 },
    })
  );
  check("MS-C flow FAIL", r.status === "FAIL");
}

console.log(`\nResult: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
console.log("ALL FORMULA REFERENCE CASES VERIFIED");
