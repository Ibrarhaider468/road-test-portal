import { FormEvent, useEffect, useMemo, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import type { Lane } from "@prisma/client";
import { AppLayout } from "@/components/layout/AppLayout";
import {
  PendingAttachmentPicker,
  uploadPendingAttachments,
} from "@/components/attachments/AttachmentPanel";
import { DynamicTestEntryForm } from "@/components/tests/DynamicTestEntryForm";
import { useAuth } from "@/contexts/AuthContext";
import { useOffline } from "@/contexts/OfflineContext";
import {
  runCalculation,
  type FormulaConfig,
  type RawInputs,
} from "@/lib/calculationEngine";
import {
  cacheTestTypes,
  enqueueSubmission,
  getCachedTestTypes,
  newLocalId,
} from "@/lib/offline/db";
import { filesToQueuedAttachments } from "@/lib/offline/sync";
import { requestBackgroundSync } from "@/lib/pwa/registerSW";
import { formatChainageRange } from "@/utils/chainage";

type TestTypeOption = {
  id: string;
  name: string;
  isComposite: boolean;
  formulaConfig: FormulaConfig;
};

const LANES: Lane[] = ["LEFT", "RIGHT", "CENTER"];

function cleanRawInputs(rawInputs: RawInputs): RawInputs {
  const cleaned: RawInputs = { ...rawInputs };
  for (const [k, v] of Object.entries(cleaned)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const map: Record<string, number> = {};
      for (const [sk, sv] of Object.entries(v as Record<string, unknown>)) {
        if (sv === "" || sv === null || sv === undefined) continue;
        map[sk] = Number(sv);
      }
      cleaned[k] = map;
    }
  }
  return cleaned;
}

export default function NewTestResultPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { online, refreshQueue, syncNow } = useOffline();
  const projectId = typeof router.query.id === "string" ? router.query.id : "";
  const supersedesId =
    typeof router.query.supersedes === "string" ? router.query.supersedes : "";

  const [testTypes, setTestTypes] = useState<TestTypeOption[]>([]);
  const [testTypeId, setTestTypeId] = useState("");
  const [chainageFrom, setChainageFrom] = useState("");
  const [chainageTo, setChainageTo] = useState("");
  const [lane, setLane] = useState<Lane>("LEFT");
  const [rawInputs, setRawInputs] = useState<RawInputs>({});
  const [error, setError] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [projectLabel, setProjectLabel] = useState("");
  const [queuedNotice, setQueuedNotice] = useState<{
    passFail: string | null;
    messages: string[];
  } | null>(null);
  const [localPreview, setLocalPreview] = useState<{
    passFail: string | null;
    messages: string[];
  } | null>(null);

  const companyKey = user?.companyId || "unknown";

  const selected = useMemo(
    () => testTypes.find((t) => t.id === testTypeId) || null,
    [testTypes, testTypeId]
  );

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/test-types", { credentials: "include" });
        const body = await res.json().catch(() => null);
        if (res.ok) {
          const rows = (body.data.testTypes as TestTypeOption[]).filter(
            (t) => t.formulaConfig?.engineKey
          );
          setTestTypes(rows);
          await cacheTestTypes(companyKey, rows);
          if (!supersedesId && rows[0]) setTestTypeId(rows[0].id);
          return;
        }
      } catch {
        /* fall through to cache */
      }
      const cached = await getCachedTestTypes(companyKey);
      if (cached.length) {
        setTestTypes(cached);
        if (!supersedesId && cached[0]) setTestTypeId(cached[0].id);
      } else if (!navigator.onLine) {
        setError(
          "You’re offline and no test types are cached yet. Open this page online once, then try again."
        );
      }
    })();
  }, [supersedesId, companyKey]);

  useEffect(() => {
    if (!projectId) return;
    void (async () => {
      try {
        const res = await fetch(`/api/projects/${projectId}`, { credentials: "include" });
        const body = await res.json().catch(() => null);
        if (res.ok) setProjectLabel(body.data.project.roadName || projectId);
        else setProjectLabel(projectId);
      } catch {
        setProjectLabel(projectId);
      }
    })();
  }, [projectId]);

  useEffect(() => {
    if (!supersedesId) return;
    void (async () => {
      try {
        const res = await fetch(`/api/test-results/${supersedesId}`, {
          credentials: "include",
        });
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          setError(body?.error || "Could not load rejected result to resubmit");
          return;
        }
        const r = body.data.result;
        if (r.status !== "REJECTED") {
          setError("Only rejected results can be resubmitted");
          return;
        }
        setTestTypeId(r.testTypeId || r.testType.id);
        setChainageFrom(r.chainageFrom);
        setChainageTo(r.chainageTo);
        setLane(r.lane);
        setRawInputs(r.rawInputs || {});
        setRejectionReason(r.rejectionReason || "");
      } catch {
        setError("Could not load rejected result while offline");
      }
    })();
  }, [supersedesId]);

  useEffect(() => {
    if (supersedesId) return;
    setRawInputs({});
    setLocalPreview(null);
  }, [testTypeId, supersedesId]);

  // Live local PASS/FAIL preview as inputs change
  useEffect(() => {
    if (!selected?.formulaConfig?.engineKey) {
      setLocalPreview(null);
      return;
    }
    try {
      const cleaned = cleanRawInputs(rawInputs);
      const calc = runCalculation(cleaned, selected.formulaConfig);
      setLocalPreview({ passFail: calc.status, messages: calc.messages });
    } catch {
      setLocalPreview(null);
    }
  }, [rawInputs, selected]);

  async function queueOffline(cleaned: RawInputs) {
    if (!selected) return;
    let calc;
    try {
      calc = runCalculation(cleaned, selected.formulaConfig);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not calculate locally");
      setSubmitting(false);
      return;
    }

    await enqueueSubmission({
      id: newLocalId(),
      createdAt: Date.now(),
      projectId,
      projectLabel: projectLabel || projectId,
      payload: {
        testTypeId,
        chainageFrom,
        chainageTo,
        lane,
        rawInputs: cleaned,
        ...(supersedesId ? { supersedesId } : {}),
      },
      clientPreview: {
        testTypeName: selected.name,
        passFail: calc.status,
        messages: calc.messages,
        calculatedOutputs: {
          ...calc.calculatedOutputs,
          enginePassFail: calc.status,
          engineMessages: calc.messages,
          engineKey: selected.formulaConfig.engineKey,
        },
      },
      attachments: await filesToQueuedAttachments(pendingFiles),
    });

    await refreshQueue();
    await requestBackgroundSync();
    setQueuedNotice({ passFail: calc.status, messages: calc.messages });
    setSubmitting(false);
    setPendingFiles([]);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!projectId || !selected) return;
    setSubmitting(true);
    setError("");
    setQueuedNotice(null);

    const cleaned = cleanRawInputs(rawInputs);

    // Always compute locally first so field staff see PASS/FAIL immediately
    let localCalc;
    try {
      localCalc = runCalculation(cleaned, selected.formulaConfig);
      setLocalPreview({ passFail: localCalc.status, messages: localCalc.messages });
    } catch (err) {
      setSubmitting(false);
      setError(err instanceof Error ? err.message : "Invalid inputs for calculation");
      return;
    }

    if (!navigator.onLine) {
      await queueOffline(cleaned);
      return;
    }

    try {
      const res = await fetch(`/api/projects/${projectId}/test-results`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          testTypeId,
          chainageFrom,
          chainageTo,
          lane,
          rawInputs: cleaned,
          ...(supersedesId ? { supersedesId } : {}),
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        // Network-ish failure after online check — queue instead
        if (res.status >= 500) {
          await queueOffline(cleaned);
          setError(
            `Server error — saved offline as pending sync (local ${localCalc.status}).`
          );
          return;
        }
        setSubmitting(false);
        setError(body?.error || "Could not save test result");
        return;
      }

      const newId = body.data.result.id as string;
      if (pendingFiles.length > 0) {
        const uploaded = await uploadPendingAttachments(newId, pendingFiles);
        if (!uploaded.ok) {
          setSubmitting(false);
          setError(
            `Result saved, but attachments failed: ${uploaded.error}. You can retry from the detail page.`
          );
          void router.push(`/projects/${projectId}/tests/${newId}`);
          return;
        }
      }

      setSubmitting(false);
      void router.push(`/projects/${projectId}/tests/${newId}`);
    } catch {
      // Fetch failed (offline mid-request)
      await queueOffline(cleaned);
    }
  }

  return (
    <>
      <Head>
        <title>{supersedesId ? "Resubmit Test" : "Enter Test Result"} · RoadTest Portal</title>
      </Head>
      <AppLayout title={supersedesId ? "Resubmit corrected result" : "Enter test result"}>
        <div className="mx-auto max-w-3xl space-y-4">
          <p className="text-sm text-gray-600">
            <Link href={`/projects/${projectId}`} className="text-primary hover:underline">
              ← Back to project
            </Link>
          </p>

          {!online && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              You’re offline. Entries will be stored locally and marked{" "}
              <strong>pending sync</strong> until connectivity returns.
            </div>
          )}

          {queuedNotice && (
            <div className="rounded-md border border-primary/20 bg-primary-50 px-4 py-3 text-sm text-primary">
              <p className="font-semibold">
                Saved offline · Pending sync · Local result:{" "}
                <span
                  className={
                    queuedNotice.passFail === "PASS"
                      ? "text-emerald-700"
                      : queuedNotice.passFail === "FAIL"
                        ? "text-red-700"
                        : ""
                  }
                >
                  {queuedNotice.passFail}
                </span>
              </p>
              <p className="mt-1 text-xs text-primary/80">
                {queuedNotice.messages.join(" · ") || "Queued for upload when you’re back online."}
              </p>
              <div className="mt-2 flex flex-wrap gap-3 text-xs">
                <Link href="/offline-queue" className="font-semibold underline">
                  View sync queue
                </Link>
                {online && (
                  <button type="button" className="underline" onClick={() => void syncNow()}>
                    Sync now
                  </button>
                )}
              </div>
            </div>
          )}

          {rejectionReason && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <p className="font-semibold">Previous rejection reason</p>
              <p className="mt-1">{rejectionReason}</p>
              <p className="mt-2 text-xs">
                The rejected record is kept for audit. This form creates a new PENDING_REVIEW entry.
              </p>
            </div>
          )}

          <form onSubmit={onSubmit} className="space-y-5">
            {error && (
              <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
                {error}
              </p>
            )}

            <section className="grid gap-3 border border-gray-200 bg-white p-4 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-sm font-medium">Test type</span>
                <select
                  value={testTypeId}
                  onChange={(e) => setTestTypeId(e.target.value)}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                  required
                  disabled={!!supersedesId}
                >
                  {testTypes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                      {t.isComposite ? " (composite)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Chainage from</span>
                <input
                  required
                  value={chainageFrom}
                  onChange={(e) => setChainageFrom(e.target.value)}
                  placeholder="12+000"
                  className="w-full rounded-md border border-gray-300 px-3 py-2 font-mono text-sm"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Chainage to</span>
                <input
                  required
                  value={chainageTo}
                  onChange={(e) => setChainageTo(e.target.value)}
                  placeholder="12+050"
                  className="w-full rounded-md border border-gray-300 px-3 py-2 font-mono text-sm"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-sm font-medium">Lane</span>
                <select
                  value={lane}
                  onChange={(e) => setLane(e.target.value as Lane)}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                >
                  {LANES.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              {chainageFrom && chainageTo && (
                <p className="sm:col-span-2 text-xs text-gray-500">
                  Range: {formatChainageRange(chainageFrom, chainageTo)}
                </p>
              )}
            </section>

            {selected && (
              <DynamicTestEntryForm
                config={selected.formulaConfig}
                values={rawInputs}
                onChange={setRawInputs}
              />
            )}

            {localPreview?.passFail && (
              <div
                className={`rounded-md border px-4 py-3 text-sm ${
                  localPreview.passFail === "PASS"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-red-200 bg-red-50 text-red-900"
                }`}
              >
                <p className="font-semibold">
                  Local calculation: {localPreview.passFail}
                  {!online ? " (will sync later — server re-validates)" : ""}
                </p>
                {localPreview.messages.length > 0 && (
                  <p className="mt-1 text-xs">{localPreview.messages.join(" · ")}</p>
                )}
              </div>
            )}

            <PendingAttachmentPicker files={pendingFiles} onChange={setPendingFiles} />

            <button
              type="submit"
              disabled={submitting || !selected}
              className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-600 disabled:opacity-60"
            >
              {submitting
                ? !online
                  ? "Saving offline…"
                  : pendingFiles.length
                    ? "Saving & uploading…"
                    : "Calculating & saving…"
                : !online
                  ? "Calculate & queue for sync"
                  : supersedesId
                    ? "Resubmit for review"
                    : "Calculate & save (Pending Review)"}
            </button>
          </form>
        </div>
      </AppLayout>
    </>
  );
}
