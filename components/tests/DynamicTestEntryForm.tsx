import { useEffect, useMemo, useState } from "react";
import type { FormulaConfig, FormulaInputField, RawInputs } from "@/lib/calculationEngine";

type Props = {
  config: FormulaConfig;
  values: RawInputs;
  onChange: (next: RawInputs) => void;
};

function FieldInput({
  field,
  value,
  onChange,
}: {
  field: FormulaInputField;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  if (field.type === "select") {
    return (
      <select
        value={typeof value === "string" ? value : ""}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
      >
        <option value="">Select…</option>
        {(field.options || []).map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    );
  }

  if (field.type === "sieve_map") {
    const map = (value && typeof value === "object" ? value : {}) as Record<string, number | "">;
    const sieves = field.sievesMm || [];
    return (
      <div className="grid gap-2 sm:grid-cols-3">
        {sieves.map((sieve) => {
          const key = String(sieve);
          return (
            <label key={key} className="block text-xs">
              <span className="mb-1 block text-gray-600">{sieve} mm retained (g)</span>
              <input
                type="number"
                step="any"
                value={map[key] ?? ""}
                onChange={(e) => {
                  const next = { ...map };
                  next[key] = e.target.value === "" ? "" : Number(e.target.value);
                  onChange(next);
                }}
                className="w-full rounded-md border border-gray-300 px-2 py-1.5 font-mono text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
              />
            </label>
          );
        })}
      </div>
    );
  }

  return (
    <input
      type={field.type === "number" ? "number" : "text"}
      step="any"
      value={value === undefined || value === null ? "" : String(value)}
      onChange={(e) =>
        onChange(field.type === "number" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value)
      }
      className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
    />
  );
}

export function DynamicTestEntryForm({ config, values, onChange }: Props) {
  const groups = config.inputGroups || [];

  useEffect(() => {
    // Apply defaults once for empty keys
    const next = { ...values };
    let changed = false;
    for (const group of groups) {
      for (const field of group.fields) {
        if (next[field.key] === undefined && field.default !== undefined) {
          next[field.key] = field.default;
          changed = true;
        }
      }
    }
    if (changed) onChange(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.engineKey]);

  const stepLabels = useMemo(() => groups.map((g) => g.label), [groups]);

  return (
    <div className="space-y-6">
      {config.isComposite && stepLabels.length > 1 && (
        <ol className="flex flex-wrap gap-2 text-xs text-gray-500">
          {stepLabels.map((label, idx) => (
            <li key={label} className="rounded bg-gray-100 px-2 py-1">
              Step {idx + 1}: {label}
            </li>
          ))}
        </ol>
      )}

      {groups.map((group) => (
        <section key={group.id} className="border border-gray-200 bg-white p-4">
          <h4 className="text-sm font-semibold text-primary">{group.label}</h4>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {group.fields.map((field) => (
              <label
                key={field.key}
                className={field.type === "sieve_map" ? "block sm:col-span-2" : "block"}
              >
                <span className="mb-1 block text-sm font-medium text-gray-700">
                  {field.label}
                  {field.unit ? ` (${field.unit})` : ""}
                  {field.required ? " *" : ""}
                </span>
                <FieldInput
                  field={field}
                  value={values[field.key]}
                  onChange={(v) => onChange({ ...values, [field.key]: v })}
                />
              </label>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
