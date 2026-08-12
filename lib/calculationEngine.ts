/**
 * Configurable test calculation engine.
 *
 * Each TestType.formulaConfig.engineKey maps to exactly one calculator.
 * Adding a new test = add one function + register it in ENGINE_REGISTRY.
 *
 * HARD RULE: thresholds always come from formulaConfig (authority/project editable),
 * never hardcoded in the calculator beyond safe numeric defaults used only when
 * a threshold key is missing.
 */

export type PassFailStatus = "PASS" | "FAIL";

export type InputFieldType = "number" | "text" | "select" | "sieve_map";

export type FormulaInputField = {
  key: string;
  label: string;
  unit?: string;
  type: InputFieldType;
  required?: boolean;
  options?: string[];
  default?: number | string;
  /** For sieve_map: list of sieve openings in mm */
  sievesMm?: number[];
};

export type FormulaInputGroup = {
  id: string;
  label: string;
  fields: FormulaInputField[];
};

export type ThresholdNumber = number;
export type ThresholdRange = { min?: number; max?: number };
export type GradationEnvelope = Array<{ sieveMm: number; minPassing: number; maxPassing: number }>;

export type FormulaConfig = {
  engineKey: string;
  authority?: string;
  description?: string;
  isComposite?: boolean;
  inputGroups: FormulaInputGroup[];
  thresholds: Record<string, ThresholdNumber | ThresholdRange | GradationEnvelope | unknown>;
};

export type CalculatedOutputValue =
  | number
  | string
  | boolean
  | null
  | Record<string, number>
  | Record<string, { passing: number; min: number; max: number; ok: boolean }>;

export type CalculationResult = {
  calculatedOutputs: Record<string, CalculatedOutputValue>;
  status: PassFailStatus;
  messages: string[];
};

export type RawInputs = Record<string, unknown>;

type Calculator = (rawInputs: RawInputs, config: FormulaConfig) => CalculationResult;

function num(inputs: RawInputs, key: string): number {
  const v = inputs[key];
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  throw new Error(`Missing or invalid numeric input: ${key}`);
}

function round(value: number, decimals = 4): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

function thresholdNumber(config: FormulaConfig, key: string, fallback: number): number {
  const v = config.thresholds[key];
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function thresholdRange(
  config: FormulaConfig,
  key: string,
  fallback: ThresholdRange
): ThresholdRange {
  const v = config.thresholds[key];
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const r = v as ThresholdRange;
    return {
      min: typeof r.min === "number" ? r.min : fallback.min,
      max: typeof r.max === "number" ? r.max : fallback.max,
    };
  }
  return fallback;
}

function pass(outputs: CalculationResult["calculatedOutputs"], messages: string[] = []): CalculationResult {
  return { calculatedOutputs: outputs, status: "PASS", messages };
}

function fail(outputs: CalculationResult["calculatedOutputs"], messages: string[]): CalculationResult {
  return { calculatedOutputs: outputs, status: "FAIL", messages };
}

/** 1) Field Density / Degree of Compaction (composite) */
export const calcFieldDensityCompaction: Calculator = (raw, config) => {
  const mdd = num(raw, "mdd");
  const wetSoilMass = num(raw, "wetSoilMass");
  const holeVolume = num(raw, "holeVolume");
  const moisturePct = num(raw, "moisturePct");

  if (holeVolume <= 0) throw new Error("Hole volume must be > 0");
  if (mdd <= 0) throw new Error("MDD must be > 0");
  if (moisturePct < 0) throw new Error("Moisture content cannot be negative");

  const fieldWetDensity = wetSoilMass / holeVolume;
  const fieldDryDensity = fieldWetDensity / (1 + moisturePct / 100);
  const degreeOfCompactionPct = (fieldDryDensity / mdd) * 100;
  const minPct = thresholdNumber(config, "minDegreeOfCompactionPct", 95);

  const outputs = {
    fieldWetDensity: round(fieldWetDensity, 4),
    fieldDryDensity: round(fieldDryDensity, 4),
    degreeOfCompactionPct: round(degreeOfCompactionPct, 2),
    minDegreeOfCompactionPct: minPct,
  };

  if (degreeOfCompactionPct >= minPct) {
    return pass(outputs, [`Degree of compaction ${outputs.degreeOfCompactionPct}% >= ${minPct}%`]);
  }
  return fail(outputs, [
    `Degree of compaction ${outputs.degreeOfCompactionPct}% < required ${minPct}%`,
  ]);
};

/** 2) Relative Compaction — Asphalt Core vs TMD (composite) */
export const calcRelativeCompactionTmd: Calculator = (raw, config) => {
  const massInAir = num(raw, "massInAir");
  const massInWater = num(raw, "massInWater");
  const ssdMass = num(raw, "ssdMass");
  const tmd = num(raw, "tmd");

  if (tmd <= 0) throw new Error("TMD must be > 0");
  const bulkVolume = ssdMass - massInWater;
  if (bulkVolume <= 0) throw new Error("Bulk volume (SSD − mass in water) must be > 0");

  const bulkDensity = massInAir / bulkVolume;
  const relativeCompactionPct = (bulkDensity / tmd) * 100;
  const range = thresholdRange(config, "relativeCompactionRangePct", { min: 92, max: 100 });

  const outputs = {
    bulkVolume: round(bulkVolume, 4),
    bulkDensity: round(bulkDensity, 4),
    relativeCompactionPct: round(relativeCompactionPct, 2),
    rangeMinPct: range.min ?? 92,
    rangeMaxPct: range.max ?? 100,
  };

  const minOk = range.min === undefined || relativeCompactionPct >= range.min;
  const maxOk = range.max === undefined || relativeCompactionPct <= range.max;
  if (minOk && maxOk) {
    return pass(outputs, [
      `Relative compaction ${outputs.relativeCompactionPct}% within ${outputs.rangeMinPct}–${outputs.rangeMaxPct}%`,
    ]);
  }
  return fail(outputs, [
    `Relative compaction ${outputs.relativeCompactionPct}% outside ${outputs.rangeMinPct}–${outputs.rangeMaxPct}%`,
  ]);
};

/** 3) CBR (simplified governing value) */
export const calcCbr: Calculator = (raw, config) => {
  const load25 = num(raw, "loadAt2_5mm");
  const load50 = num(raw, "loadAt5_0mm");
  const std25 = num(raw, "standardLoad2_5mm");
  const std50 = num(raw, "standardLoad5_0mm");

  if (std25 <= 0 || std50 <= 0) throw new Error("Standard loads must be > 0");

  const cbr2_5 = (load25 / std25) * 100;
  const cbr5_0 = (load50 / std50) * 100;
  const governingCbrPct = Math.max(cbr2_5, cbr5_0);
  const designCbrPct = thresholdNumber(config, "designCbrPct", 8);

  const outputs = {
    cbr2_5Pct: round(cbr2_5, 2),
    cbr5_0Pct: round(cbr5_0, 2),
    governingCbrPct: round(governingCbrPct, 2),
    designCbrPct,
  };

  if (governingCbrPct >= designCbrPct) {
    return pass(outputs, [`Governing CBR ${outputs.governingCbrPct}% >= design ${designCbrPct}%`]);
  }
  return fail(outputs, [`Governing CBR ${outputs.governingCbrPct}% < design ${designCbrPct}%`]);
};

/**
 * 4) Marshall Mix Design (composite)
 * Air voids / VMA / VFA require Gmb as well as Gsb, Pb, Gmm(TMD).
 */
export const calcMarshallMixDesign: Calculator = (raw, config) => {
  const gsb = num(raw, "aggregateSpecificGravity");
  const gmb = num(raw, "bulkSpecificGravity");
  const bitumenPct = num(raw, "bitumenContentPct");
  const designBitumenPct = num(raw, "designBitumenPct");
  const tmd = num(raw, "tmd");

  if (gsb <= 0 || gmb <= 0 || tmd <= 0) throw new Error("Specific gravities and TMD must be > 0");
  if (bitumenPct < 0 || bitumenPct >= 100) throw new Error("Bitumen content % out of range");

  const airVoidsPct = (1 - gmb / tmd) * 100;
  const percentStone = 100 - bitumenPct;
  const vmaPct = 100 - (gmb * percentStone) / gsb;
  const vfaPct = vmaPct === 0 ? 0 : ((vmaPct - airVoidsPct) / vmaPct) * 100;

  const bitumenTolerance = thresholdNumber(config, "bitumenTolerancePct", 0.3);
  const airVoidsRange = thresholdRange(config, "airVoidsRangePct", { min: 3, max: 5 });
  const vmaMin = thresholdNumber(config, "vmaMinPct", 14);
  const vfaRange = thresholdRange(config, "vfaRangePct", { min: 65, max: 75 });

  const bitumenDeviation = Math.abs(bitumenPct - designBitumenPct);
  const bitumenOk = bitumenDeviation <= bitumenTolerance;
  const airOk =
    (airVoidsRange.min === undefined || airVoidsPct >= airVoidsRange.min) &&
    (airVoidsRange.max === undefined || airVoidsPct <= airVoidsRange.max);
  const vmaOk = vmaPct >= vmaMin;
  const vfaOk =
    (vfaRange.min === undefined || vfaPct >= vfaRange.min) &&
    (vfaRange.max === undefined || vfaPct <= vfaRange.max);

  const outputs = {
    airVoidsPct: round(airVoidsPct, 2),
    vmaPct: round(vmaPct, 2),
    vfaPct: round(vfaPct, 2),
    bitumenDeviationPct: round(bitumenDeviation, 3),
    bitumenTolerancePct: bitumenTolerance,
    bitumenWithinJmf: bitumenOk,
    airVoidsOk: airOk,
    vmaOk,
    vfaOk,
  };

  const messages: string[] = [];
  if (!bitumenOk) {
    messages.push(
      `Bitumen deviation ${outputs.bitumenDeviationPct}% exceeds JMF ±${bitumenTolerance}%`
    );
  }
  if (!airOk) messages.push(`Air voids ${outputs.airVoidsPct}% outside configured range`);
  if (!vmaOk) messages.push(`VMA ${outputs.vmaPct}% < minimum ${vmaMin}%`);
  if (!vfaOk) messages.push(`VFA ${outputs.vfaPct}% outside configured range`);

  if (bitumenOk && airOk && vmaOk && vfaOk) {
    return pass(outputs, ["Marshall mix volumetric properties within configured limits"]);
  }
  return fail(outputs, messages);
};

/** Sieve Analysis / Gradation */
export const calcSieveGradation: Calculator = (raw, config) => {
  const totalMass = num(raw, "totalSampleMass");
  if (totalMass <= 0) throw new Error("Total sample mass must be > 0");

  const retained = raw.retainedMassBySieve as Record<string, number> | undefined;
  if (!retained || typeof retained !== "object") {
    throw new Error("retainedMassBySieve map is required");
  }

  const envelope = config.thresholds.gradationEnvelope as GradationEnvelope | undefined;
  if (!Array.isArray(envelope) || envelope.length === 0) {
    throw new Error("gradationEnvelope threshold is required in formulaConfig");
  }

  // Sort sieves descending (coarsest first) for cumulative retained
  const sieves = Object.keys(retained)
    .map(Number)
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => b - a);

  let cumulativeRetained = 0;
  const percentPassing: Record<string, number> = {};
  for (const sieve of sieves) {
    const mass = Number(retained[String(sieve)] ?? retained[sieve as unknown as string] ?? 0);
    if (!Number.isFinite(mass) || mass < 0) throw new Error(`Invalid retained mass for sieve ${sieve}`);
    cumulativeRetained += mass;
    const passing = ((totalMass - cumulativeRetained) / totalMass) * 100;
    percentPassing[String(sieve)] = round(Math.max(0, passing), 2);
  }

  const sieveResults: Record<string, { passing: number; min: number; max: number; ok: boolean }> = {};
  let allOk = true;
  for (const band of envelope) {
    const key = String(band.sieveMm);
    const passing = percentPassing[key];
    if (passing === undefined) {
      allOk = false;
      sieveResults[key] = {
        passing: NaN,
        min: band.minPassing,
        max: band.maxPassing,
        ok: false,
      };
      continue;
    }
    const ok = passing >= band.minPassing && passing <= band.maxPassing;
    if (!ok) allOk = false;
    sieveResults[key] = {
      passing,
      min: band.minPassing,
      max: band.maxPassing,
      ok,
    };
  }

  const outputs = {
    percentPassing,
    sieveResults,
    withinEnvelope: allOk,
  };

  if (allOk) return pass(outputs, ["All sieves within gradation envelope"]);
  return fail(outputs, ["One or more sieves outside gradation envelope"]);
};

/** Slump Test */
export const calcSlump: Calculator = (raw, config) => {
  const slumpMm = num(raw, "slumpMm");
  const range = thresholdRange(config, "slumpRangeMm", { min: 25, max: 100 });
  const outputs = {
    slumpMm: round(slumpMm, 1),
    rangeMinMm: range.min ?? 25,
    rangeMaxMm: range.max ?? 100,
  };
  const ok =
    (range.min === undefined || slumpMm >= range.min) &&
    (range.max === undefined || slumpMm <= range.max);
  if (ok) return pass(outputs, [`Slump ${slumpMm} mm within range`]);
  return fail(outputs, [
    `Slump ${slumpMm} mm outside ${outputs.rangeMinMm}–${outputs.rangeMaxMm} mm`,
  ]);
};

/** Cube/Cylinder Compressive Strength */
export const calcCompressiveStrength: Calculator = (raw, config) => {
  const failureLoadKN = num(raw, "failureLoadKN");
  const areaMm2 = num(raw, "crossSectionMm2");
  const designFck = thresholdNumber(config, "designFckMPa", num(raw, "designFckMPa"));

  if (areaMm2 <= 0) throw new Error("Cross-section area must be > 0");

  const compressiveStrengthMPa = (failureLoadKN * 1000) / areaMm2;
  const outputs = {
    compressiveStrengthMPa: round(compressiveStrengthMPa, 2),
    designFckMPa: designFck,
  };

  if (compressiveStrengthMPa >= designFck) {
    return pass(outputs, [
      `Strength ${outputs.compressiveStrengthMPa} MPa >= design ${designFck} MPa`,
    ]);
  }
  return fail(outputs, [
    `Strength ${outputs.compressiveStrengthMPa} MPa < design ${designFck} MPa`,
  ]);
};

/** Los Angeles Abrasion */
export const calcLosAngelesAbrasion: Calculator = (raw, config) => {
  const originalMass = num(raw, "originalMass");
  const finalMass = num(raw, "finalMass");
  if (originalMass <= 0) throw new Error("Original mass must be > 0");
  if (finalMass < 0 || finalMass > originalMass) {
    throw new Error("Final mass must be between 0 and original mass");
  }

  const wearLossPct = ((originalMass - finalMass) / originalMass) * 100;
  const maxWearPct = thresholdNumber(config, "maxWearLossPct", 40);
  const outputs = {
    wearLossPct: round(wearLossPct, 2),
    maxWearLossPct: maxWearPct,
  };

  if (wearLossPct <= maxWearPct) {
    return pass(outputs, [`Wear loss ${outputs.wearLossPct}% <= ${maxWearPct}%`]);
  }
  return fail(outputs, [`Wear loss ${outputs.wearLossPct}% > max ${maxWearPct}%`]);
};

/** Marshall Stability & Flow */
export const calcMarshallStabilityFlow: Calculator = (raw, config) => {
  const stabilityKN = num(raw, "stabilityKN");
  const flowMm = num(raw, "flowMm");
  const minStability = thresholdNumber(config, "minStabilityKN", 8);
  const flowRange = thresholdRange(config, "flowRangeMm", { min: 2, max: 4 });

  const stabilityOk = stabilityKN >= minStability;
  const flowOk =
    (flowRange.min === undefined || flowMm >= flowRange.min) &&
    (flowRange.max === undefined || flowMm <= flowRange.max);

  const outputs = {
    stabilityKN: round(stabilityKN, 2),
    flowMm: round(flowMm, 2),
    minStabilityKN: minStability,
    flowMinMm: flowRange.min ?? 2,
    flowMaxMm: flowRange.max ?? 4,
    stabilityOk,
    flowOk,
  };

  const messages: string[] = [];
  if (!stabilityOk) messages.push(`Stability ${stabilityKN} kN < ${minStability} kN`);
  if (!flowOk) {
    messages.push(`Flow ${flowMm} mm outside ${outputs.flowMinMm}–${outputs.flowMaxMm} mm`);
  }

  if (stabilityOk && flowOk) {
    return pass(outputs, ["Stability and flow within limits"]);
  }
  return fail(outputs, messages);
};

export const ENGINE_REGISTRY: Record<string, Calculator> = {
  field_density_compaction: calcFieldDensityCompaction,
  relative_compaction_tmd: calcRelativeCompactionTmd,
  cbr: calcCbr,
  marshall_mix_design: calcMarshallMixDesign,
  sieve_gradation: calcSieveGradation,
  slump: calcSlump,
  compressive_strength: calcCompressiveStrength,
  los_angeles_abrasion: calcLosAngelesAbrasion,
  marshall_stability_flow: calcMarshallStabilityFlow,
};

export function listEngineKeys(): string[] {
  return Object.keys(ENGINE_REGISTRY);
}

export function runCalculation(rawInputs: RawInputs, config: FormulaConfig): CalculationResult {
  const key = config.engineKey;
  if (!key || !ENGINE_REGISTRY[key]) {
    throw new Error(`Unknown or missing engineKey: ${key || "(empty)"}`);
  }
  return ENGINE_REGISTRY[key](rawInputs, config);
}

/** Deep-merge project threshold overrides onto a base formulaConfig. */
export function mergeFormulaConfig(
  base: FormulaConfig,
  override?: Partial<FormulaConfig> | null
): FormulaConfig {
  if (!override) return base;
  return {
    ...base,
    ...override,
    inputGroups: override.inputGroups ?? base.inputGroups,
    thresholds: {
      ...base.thresholds,
      ...(override.thresholds ?? {}),
    },
  };
}
