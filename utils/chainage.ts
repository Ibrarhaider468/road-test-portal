/**
 * Road engineering chainage helpers.
 * Canonical display form: "12+000" (km + metres).
 */

const CHAINAGE_RE = /^(\d+)\+(\d{1,3})$/;

/** Parse "12+000", "12+0", or loosely "12+000 " into km and metres. */
export function parseChainage(input: string): { km: number; metres: number } | null {
  const trimmed = input.trim().replace(/\s+/g, "");
  const match = CHAINAGE_RE.exec(trimmed);
  if (!match) return null;
  const km = Number(match[1]);
  const metres = Number(match[2]);
  if (!Number.isFinite(km) || !Number.isFinite(metres) || metres > 999) return null;
  return { km, metres };
}

export function isValidChainage(input: string): boolean {
  return parseChainage(input) !== null;
}

/** Normalize to padded form, e.g. "5+2" → "5+002". */
export function normalizeChainage(input: string): string | null {
  const parsed = parseChainage(input);
  if (!parsed) return null;
  return `${parsed.km}+${String(parsed.metres).padStart(3, "0")}`;
}

/** Format a range for UI: "0+000 to 5+200". */
export function formatChainageRange(from: string, to: string): string {
  const a = normalizeChainage(from) ?? from.trim();
  const b = normalizeChainage(to) ?? to.trim();
  return `${a} to ${b}`;
}

/** Compare two chainages numerically (metres along road). */
export function chainageToMetres(input: string): number | null {
  const parsed = parseChainage(input);
  if (!parsed) return null;
  return parsed.km * 1000 + parsed.metres;
}

export function isChainageRangeValid(from: string, to: string): boolean {
  const a = chainageToMetres(from);
  const b = chainageToMetres(to);
  if (a === null || b === null) return false;
  return a <= b;
}
