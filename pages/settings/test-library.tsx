import { FormEvent, useCallback, useEffect, useState } from "react";
import Head from "next/head";
import type { TestStage } from "@prisma/client";
import { AppLayout } from "@/components/layout/AppLayout";
import type { FormulaConfig, FormulaInputGroup, ThresholdRange } from "@/lib/calculationEngine";

type TestTypeRow = {
  id: string;
  name: string;
  stage: TestStage;
  unit: string | null;
  secondaryUnit: string | null;
  isComposite: boolean;
  formulaConfig: FormulaConfig;
};

function isRange(v: unknown): v is ThresholdRange {
  return !!v && typeof v === "object" && !Array.isArray(v) && ("min" in v || "max" in v);
}

export default function TestLibraryPage() {
  const [testTypes, setTestTypes] = useState<TestTypeRow[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const [name, setName] = useState("");
  const [unit, setUnit] = useState("");
  const [authority, setAuthority] = useState("");
  const [description, setDescription] = useState("");
  const [thresholds, setThresholds] = useState<Record<string, unknown>>({});
  const [inputGroups, setInputGroups] = useState<FormulaInputGroup[]>([]);
  const [engineKey, setEngineKey] = useState("");

  const selected = testTypes.find((t) => t.id === selectedId) || null;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const res = await fetch("/api/test-types", { credentials: "include" });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      setError(body?.error || "Failed to load test library");
      setLoading(false);
      return;
    }
    const rows = body.data.testTypes as TestTypeRow[];
    setTestTypes(rows);
    if (!selectedId && rows[0]) setSelectedId(rows[0].id);
    setLoading(false);
  }, [selectedId]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selected) return;
    const cfg = selected.formulaConfig;
    setName(selected.name);
    setUnit(selected.unit || "");
    setAuthority(cfg.authority || "");
    setDescription(cfg.description || "");
    setThresholds({ ...(cfg.thresholds || {}) });
    setInputGroups(JSON.parse(JSON.stringify(cfg.inputGroups || [])));
    setEngineKey(cfg.engineKey);
    setMessage("");
  }, [selected]);

  function updateThresholdNumber(key: string, value: string) {
    setThresholds((prev) => ({
      ...prev,
      [key]: value === "" ? "" : Number(value),
    }));
  }

  function updateThresholdRange(key: string, bound: "min" | "max", value: string) {
    setThresholds((prev) => {
      const current = isRange(prev[key]) ? { ...prev[key] } : {};
      return {
        ...prev,
        [key]: {
          ...current,
          [bound]: value === "" ? undefined : Number(value),
        },
      };
    });
  }

  function updateFieldMeta(groupIdx: number, fieldIdx: number, patch: Partial<FormulaInputGroup["fields"][number]>) {
    setInputGroups((prev) => {
      const next = [...prev];
      const group = { ...next[groupIdx], fields: [...next[groupIdx].fields] };
      group.fields[fieldIdx] = { ...group.fields[fieldIdx], ...patch };
      next[groupIdx] = group;
      return next;
    });
  }

  async function onSave(e: FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    setMessage("");
    const formulaConfig: FormulaConfig = {
      ...selected.formulaConfig,
      engineKey,
      authority,
      description,
      inputGroups,
      thresholds: thresholds as FormulaConfig["thresholds"],
    };

    const res = await fetch("/api/test-types", {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: selected.id,
        name,
        unit: unit || null,
        formulaConfig,
      }),
    });
    const body = await res.json().catch(() => null);
    setSaving(false);
    if (!res.ok) {
      setMessage(body?.error || "Save failed");
      return;
    }
    setMessage("Saved");
    await load();
  }

  return (
    <>
      <Head>
        <title>Test Library · RoadTest Portal</title>
      </Head>
      <AppLayout title="Test Library" allowedRoles={["ADMIN"]}>
        <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[280px_1fr]">
          <aside className="border border-gray-200 bg-white">
            <div className="border-b border-gray-200 px-4 py-3 text-sm font-semibold text-primary">
              Company test types
            </div>
            {loading ? (
              <p className="p-4 text-sm text-gray-500">Loading…</p>
            ) : error ? (
              <p className="p-4 text-sm text-red-600">{error}</p>
            ) : (
              <ul className="max-h-[70vh] overflow-auto">
                {testTypes.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(t.id)}
                      className={`block w-full px-4 py-3 text-left text-sm ${
                        t.id === selectedId ? "bg-primary text-white" : "hover:bg-gray-50"
                      }`}
                    >
                      <span className="font-medium">{t.name}</span>
                      <span className={`mt-0.5 block text-xs ${t.id === selectedId ? "text-primary-100" : "text-gray-500"}`}>
                        {t.isComposite ? "Composite" : "Simple"} · {t.formulaConfig.engineKey}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>

          <section>
            {!selected ? (
              <p className="text-sm text-gray-500">Select a test type to edit thresholds and fields.</p>
            ) : (
              <form onSubmit={onSave} className="space-y-6 border border-gray-200 bg-white p-6">
                <div>
                  <h2 className="text-lg font-semibold text-primary">{selected.name}</h2>
                  <p className="mt-1 text-xs text-gray-500">
                    Engine: <code>{engineKey}</code> — formulas stay in code; thresholds &amp; labels are editable.
                  </p>
                </div>

                {message && (
                  <p
                    className={`rounded-md px-3 py-2 text-sm ${
                      message === "Saved" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"
                    }`}
                  >
                    {message}
                  </p>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">Display name</span>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">Primary unit</span>
                    <input
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="mb-1 block text-sm font-medium">Authority / specification</span>
                    <input
                      value={authority}
                      onChange={(e) => setAuthority(e.target.value)}
                      placeholder="NHA / C&W / Motorway…"
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="mb-1 block text-sm font-medium">Description</span>
                    <textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      rows={2}
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                    />
                  </label>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-gray-800">Pass / fail thresholds</h3>
                  <p className="mt-1 text-xs text-gray-500">
                    Change these per company authority without deploying code.
                  </p>
                  <div className="mt-3 space-y-3">
                    {Object.entries(thresholds).map(([key, value]) => {
                      if (Array.isArray(value)) {
                        return (
                          <div key={key} className="rounded border border-gray-100 p-3">
                            <p className="text-sm font-medium text-gray-700">{key} (gradation envelope)</p>
                            <div className="mt-2 overflow-x-auto">
                              <table className="min-w-full text-left text-xs">
                                <thead>
                                  <tr className="text-gray-500">
                                    <th className="py-1 pr-3">Sieve mm</th>
                                    <th className="py-1 pr-3">Min % passing</th>
                                    <th className="py-1">Max % passing</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {value.map((row: any, idx: number) => (
                                    <tr key={idx}>
                                      <td className="py-1 pr-3 font-mono">{row.sieveMm}</td>
                                      <td className="py-1 pr-3">
                                        <input
                                          type="number"
                                          step="any"
                                          value={row.minPassing}
                                          onChange={(e) => {
                                            const next = [...value];
                                            next[idx] = { ...row, minPassing: Number(e.target.value) };
                                            setThresholds((prev) => ({ ...prev, [key]: next }));
                                          }}
                                          className="w-24 rounded border border-gray-300 px-2 py-1"
                                        />
                                      </td>
                                      <td className="py-1">
                                        <input
                                          type="number"
                                          step="any"
                                          value={row.maxPassing}
                                          onChange={(e) => {
                                            const next = [...value];
                                            next[idx] = { ...row, maxPassing: Number(e.target.value) };
                                            setThresholds((prev) => ({ ...prev, [key]: next }));
                                          }}
                                          className="w-24 rounded border border-gray-300 px-2 py-1"
                                        />
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        );
                      }

                      if (isRange(value)) {
                        return (
                          <div key={key} className="grid grid-cols-[1fr_100px_100px] items-end gap-2">
                            <p className="text-sm text-gray-700">{key}</p>
                            <label className="block text-xs">
                              Min
                              <input
                                type="number"
                                step="any"
                                value={value.min ?? ""}
                                onChange={(e) => updateThresholdRange(key, "min", e.target.value)}
                                className="mt-1 w-full rounded border border-gray-300 px-2 py-1.5"
                              />
                            </label>
                            <label className="block text-xs">
                              Max
                              <input
                                type="number"
                                step="any"
                                value={value.max ?? ""}
                                onChange={(e) => updateThresholdRange(key, "max", e.target.value)}
                                className="mt-1 w-full rounded border border-gray-300 px-2 py-1.5"
                              />
                            </label>
                          </div>
                        );
                      }

                      return (
                        <label key={key} className="grid grid-cols-[1fr_140px] items-center gap-2">
                          <span className="text-sm text-gray-700">{key}</span>
                          <input
                            type="number"
                            step="any"
                            value={typeof value === "number" ? value : String(value ?? "")}
                            onChange={(e) => updateThresholdNumber(key, e.target.value)}
                            className="rounded border border-gray-300 px-2 py-1.5 text-sm"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-gray-800">Input fields (labels &amp; units)</h3>
                  <div className="mt-3 space-y-4">
                    {inputGroups.map((group, gi) => (
                      <div key={group.id} className="rounded border border-gray-100 p-3">
                        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{group.label}</p>
                        <div className="mt-2 space-y-2">
                          {group.fields.map((field, fi) => (
                            <div key={field.key} className="grid gap-2 sm:grid-cols-2">
                              <label className="block text-xs">
                                Label
                                <input
                                  value={field.label}
                                  onChange={(e) => updateFieldMeta(gi, fi, { label: e.target.value })}
                                  className="mt-1 w-full rounded border border-gray-300 px-2 py-1.5 text-sm"
                                />
                              </label>
                              <label className="block text-xs">
                                Unit
                                <input
                                  value={field.unit || ""}
                                  onChange={(e) => updateFieldMeta(gi, fi, { unit: e.target.value })}
                                  className="mt-1 w-full rounded border border-gray-300 px-2 py-1.5 text-sm"
                                />
                              </label>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-600 disabled:opacity-60"
                >
                  {saving ? "Saving…" : "Save test type"}
                </button>
              </form>
            )}
          </section>
        </div>
      </AppLayout>
    </>
  );
}
