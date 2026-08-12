import { FormEvent, useCallback, useEffect, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { AppLayout } from "@/components/layout/AppLayout";
import {
  AttachmentPanel,
  type AttachmentView,
} from "@/components/attachments/AttachmentPanel";
import { useAuth } from "@/contexts/AuthContext";
import { canReviewTests } from "@/lib/review";
import { formatChainageRange } from "@/utils/chainage";

type DetailPayload = {
  result: {
    id: string;
    projectId: string;
    status: string;
    locked: boolean;
    passFail: string | null;
    rejectionReason: string | null;
    chainageFrom: string;
    chainageTo: string;
    lane: string;
    rawInputs: Record<string, unknown>;
    calculatedOutputs: Record<string, unknown> | null;
    enteredAt: string;
    approvedAt: string | null;
    rejectedAt: string | null;
    enteredBy: { id: string; name: string; role: string };
    approvedBy: { id: string; name: string; role: string } | null;
    rejectedBy: { id: string; name: string; role: string } | null;
    testType: { id: string; name: string };
    supersedesId: string | null;
    supersedes: {
      id: string;
      status: string;
      rejectionReason: string | null;
      rejectedAt: string | null;
    } | null;
    resubmittedAs: Array<{ id: string; status: string; enteredAt: string }>;
    attachments: AttachmentView[];
  };
  auditTrail: Array<{
    id: string;
    action: string;
    entityId: string;
    timestamp: string;
    details: Record<string, unknown> | null;
    user: { id: string; name: string; role: string };
  }>;
};

export default function TestResultDetailPage() {
  const router = useRouter();
  const { user } = useAuth();
  const projectId = typeof router.query.id === "string" ? router.query.id : "";
  const resultId = typeof router.query.resultId === "string" ? router.query.resultId : "";

  const [data, setData] = useState<DetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");
  const [acting, setActing] = useState(false);
  const [actionError, setActionError] = useState("");
  const [downloading, setDownloading] = useState(false);

  const canReview = user ? canReviewTests(user) : false;

  const load = useCallback(async () => {
    if (!resultId) return;
    setLoading(true);
    setError("");
    const res = await fetch(`/api/test-results/${resultId}`, { credentials: "include" });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      setError(body?.error || "Failed to load test result");
      setData(null);
      setLoading(false);
      return;
    }
    setData(body.data);
    setLoading(false);
  }, [resultId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onApprove() {
    if (!resultId) return;
    setActing(true);
    setActionError("");
    const res = await fetch(`/api/test-results/${resultId}/approve`, {
      method: "POST",
      credentials: "include",
    });
    const body = await res.json().catch(() => null);
    setActing(false);
    if (!res.ok) {
      setActionError(body?.error || "Approve failed");
      return;
    }
    await load();
  }

  async function onReject(e: FormEvent) {
    e.preventDefault();
    if (!resultId) return;
    setActing(true);
    setActionError("");
    const res = await fetch(`/api/test-results/${resultId}/reject`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    });
    const body = await res.json().catch(() => null);
    setActing(false);
    if (!res.ok) {
      setActionError(body?.error || "Reject failed");
      return;
    }
    setReason("");
    await load();
  }

  async function downloadReport() {
    if (!projectId || !resultId) return;
    setDownloading(true);
    setActionError("");
    try {
      const res = await fetch(`/api/projects/${projectId}/reports/${resultId}`, {
        credentials: "include",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setActionError(body?.error || "Could not generate report");
        setDownloading(false);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `test-report-${resultId.slice(0, 8)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setActionError("Download failed");
    }
    setDownloading(false);
  }

  const result = data?.result;
  const isOwner = !!(user && result && user.id === result.enteredBy.id);
  const showRejectBanner = result?.status === "REJECTED" && result.rejectionReason;
  const canResubmit = result?.status === "REJECTED" && (isOwner || user?.role === "ADMIN");

  return (
    <>
      <Head>
        <title>Test Result · RoadTest Portal</title>
      </Head>
      <AppLayout title="Test result">
        <div className="mx-auto max-w-4xl space-y-6">
          <p className="text-sm text-gray-600">
            <Link href={`/projects/${projectId}`} className="text-primary hover:underline">
              ← Back to project
            </Link>
            {canReview && (
              <>
                {" · "}
                <Link href={`/projects/${projectId}/review`} className="text-primary hover:underline">
                  Pending review queue
                </Link>
              </>
            )}
          </p>

          {loading ? (
            <p className="text-sm text-gray-500">Loading…</p>
          ) : error ? (
            <p className="text-sm text-red-600">{error}</p>
          ) : result ? (
            <>
              <section className="border border-gray-200 bg-white p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-wide text-gray-500">{result.testType.name}</p>
                    <h2 className="mt-1 text-xl font-semibold text-primary">
                      {formatChainageRange(result.chainageFrom, result.chainageTo)} · {result.lane}
                    </h2>
                    <p className="mt-2 text-sm text-gray-600">
                      Status: <strong>{result.status.replace(/_/g, " ")}</strong>
                      {result.locked ? " · Locked" : ""}
                      {" · Calc: "}
                      <strong
                        className={
                          result.passFail === "PASS"
                            ? "text-emerald-700"
                            : result.passFail === "FAIL"
                              ? "text-red-700"
                              : ""
                        }
                      >
                        {result.passFail || "—"}
                      </strong>
                    </p>
                  </div>
                  {result.status === "APPROVED" && result.locked && (
                    <button
                      type="button"
                      onClick={() => void downloadReport()}
                      disabled={downloading}
                      className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-600 disabled:opacity-60"
                    >
                      {downloading ? "Generating…" : "Generate Report (PDF)"}
                    </button>
                  )}
                </div>

                {actionError && (
                  <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</p>
                )}

                {showRejectBanner && (
                  <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                    <p className="font-semibold">Rejected</p>
                    <p className="mt-1">
                      {result.rejectedBy ? `By ${result.rejectedBy.name}: ` : ""}
                      {result.rejectionReason}
                    </p>
                    {canResubmit && (
                      <Link
                        href={`/projects/${projectId}/tests/new?supersedes=${result.id}`}
                        className="mt-3 inline-block font-semibold text-primary hover:underline"
                      >
                        Resubmit corrected entry →
                      </Link>
                    )}
                  </div>
                )}

                {result.locked && (
                  <p className="mt-4 rounded-md bg-gray-100 px-3 py-2 text-sm text-gray-700">
                    This record is approved and locked. Inputs and outputs are read-only.
                  </p>
                )}

                {canReview && result.status === "PENDING_REVIEW" && (
                  <div className="mt-6 space-y-4 border-t border-gray-100 pt-4">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={acting}
                        onClick={() => void onApprove()}
                        className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                      >
                        {acting ? "Working…" : "Approve & lock"}
                      </button>
                    </div>
                    <form onSubmit={onReject} className="space-y-2">
                      <label className="block">
                        <span className="mb-1 block text-sm font-medium text-gray-700">
                          Rejection reason
                        </span>
                        <textarea
                          required
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                          rows={3}
                          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                          placeholder="Explain what the technician should correct…"
                        />
                      </label>
                      <button
                        type="submit"
                        disabled={acting}
                        className="rounded-md border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                      >
                        Reject
                      </button>
                    </form>
                  </div>
                )}
              </section>

              <div className="grid gap-6 md:grid-cols-2">
                <section className="border border-gray-200 bg-white p-6">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
                    Raw inputs {result.locked ? "(read-only)" : ""}
                  </h3>
                  <pre className="mt-3 overflow-x-auto rounded bg-gray-50 p-3 text-xs text-gray-800">
                    {JSON.stringify(result.rawInputs, null, 2)}
                  </pre>
                </section>
                <section className="border border-gray-200 bg-white p-6">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
                    Calculated outputs {result.locked ? "(read-only)" : ""}
                  </h3>
                  <pre className="mt-3 overflow-x-auto rounded bg-gray-50 p-3 text-xs text-gray-800">
                    {JSON.stringify(result.calculatedOutputs, null, 2)}
                  </pre>
                </section>
              </div>

              <AttachmentPanel
                testResultId={result.id}
                attachments={result.attachments || []}
                canUpload={!result.locked && result.status !== "APPROVED"}
                canDelete={(a) => {
                  if (result.locked || result.status === "APPROVED") return false;
                  if (!user) return false;
                  return (
                    user.id === a.uploadedByUserId ||
                    user.role === "ADMIN" ||
                    user.role === "SITE_ENGINEER"
                  );
                }}
                onChanged={load}
              />

              <section className="border border-gray-200 bg-white p-6">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
                  Activity / audit trail
                </h3>
                <ul className="mt-4 space-y-3">
                  {(data?.auditTrail || []).map((log) => (
                    <li key={log.id} className="border-l-2 border-accent pl-3 text-sm">
                      <p className="font-medium text-gray-900">
                        {log.action.replace(/_/g, " ")}
                        {log.entityId !== result.id ? ` (related ${log.entityId.slice(0, 8)}…)` : ""}
                      </p>
                      <p className="text-xs text-gray-500">
                        {log.user.name} ({log.user.role.replace(/_/g, " ")}) ·{" "}
                        {new Date(log.timestamp).toLocaleString()}
                      </p>
                      {log.details && (
                        <p className="mt-1 text-xs text-gray-600">
                          {typeof log.details === "object" && "reason" in log.details
                            ? `Reason: ${String((log.details as { reason?: string }).reason)}`
                            : null}
                          {typeof log.details === "object" && "supersedesId" in log.details
                            ? ` Resubmits ${(log.details as { supersedesId?: string }).supersedesId?.slice(0, 8)}…`
                            : null}
                        </p>
                      )}
                    </li>
                  ))}
                  {(data?.auditTrail || []).length === 0 && (
                    <li className="text-sm text-gray-500">No audit events yet.</li>
                  )}
                </ul>
              </section>
            </>
          ) : null}
        </div>
      </AppLayout>
    </>
  );
}
