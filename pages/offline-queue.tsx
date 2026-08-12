import Head from "next/head";
import Link from "next/link";
import { useEffect } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { useOffline } from "@/contexts/OfflineContext";
import { deleteSubmission } from "@/lib/offline/db";
import { formatChainageRange } from "@/utils/chainage";

export default function OfflineQueuePage() {
  const { submissions, refreshQueue, syncNow, syncing, online, lastMessage } = useOffline();

  useEffect(() => {
    void refreshQueue();
  }, [refreshQueue]);

  async function dismiss(id: string) {
    if (!confirm("Remove this queued submission? It will not be sent to the server.")) return;
    await deleteSubmission(id);
    await refreshQueue();
  }

  return (
    <>
      <Head>
        <title>Offline queue · RoadTest Portal</title>
      </Head>
      <AppLayout title="Offline sync queue">
        <div className="mx-auto max-w-3xl space-y-4">
          <p className="text-sm text-gray-600">
            <Link href="/dashboard" className="text-primary hover:underline">
              ← Dashboard
            </Link>
          </p>

          <div className="flex flex-wrap items-center justify-between gap-3 border border-gray-200 bg-white px-4 py-3">
            <div>
              <p className="text-sm font-medium text-primary">
                {online ? "Online" : "Offline"} · {submissions.length} item
                {submissions.length === 1 ? "" : "s"}
              </p>
              {lastMessage && <p className="mt-1 text-xs text-gray-500">{lastMessage}</p>}
            </div>
            <button
              type="button"
              disabled={syncing || submissions.length === 0}
              onClick={() => void syncNow()}
              className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-600 disabled:opacity-50"
            >
              {syncing ? "Syncing…" : "Sync now"}
            </button>
          </div>

          {submissions.length === 0 ? (
            <p className="text-sm text-gray-500">No queued submissions.</p>
          ) : (
            <ul className="space-y-3">
              {submissions.map((s) => (
                <li key={s.id} className="border border-gray-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-gray-900">
                        {s.clientPreview.testTypeName} ·{" "}
                        <span
                          className={
                            s.clientPreview.passFail === "PASS"
                              ? "text-emerald-700"
                              : s.clientPreview.passFail === "FAIL"
                                ? "text-red-700"
                                : ""
                          }
                        >
                          {s.clientPreview.passFail || "—"}
                        </span>
                      </p>
                      <p className="mt-1 text-xs text-gray-600">
                        {s.projectLabel} ·{" "}
                        {formatChainageRange(s.payload.chainageFrom, s.payload.chainageTo)} ·{" "}
                        {s.payload.lane}
                      </p>
                      <p className="mt-1 text-xs uppercase tracking-wide text-gray-500">
                        {s.status === "pending" || s.status === "syncing"
                          ? "Pending sync"
                          : s.status}
                        {s.attachments.length
                          ? ` · ${s.attachments.length} attachment(s)`
                          : ""}
                      </p>
                      {s.lastError && (
                        <p className="mt-2 rounded-md bg-red-50 px-2 py-1.5 text-xs text-red-800">
                          {s.lastError}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void dismiss(s.id)}
                      className="text-xs text-red-700 hover:underline"
                    >
                      Discard
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </AppLayout>
    </>
  );
}
