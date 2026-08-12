import { useCallback, useEffect, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { AppLayout } from "@/components/layout/AppLayout";
import { formatChainageRange } from "@/utils/chainage";

type PendingRow = {
  id: string;
  testTypeName: string;
  chainageFrom: string;
  chainageTo: string;
  lane: string;
  status: string;
  passFail: string | null;
  enteredAt: string;
  enteredBy: { id: string; name: string; role: string };
};

export default function PendingReviewPage() {
  const router = useRouter();
  const projectId = typeof router.query.id === "string" ? router.query.id : "";
  const [rows, setRows] = useState<PendingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError("");
    const res = await fetch(`/api/projects/${projectId}/test-results?status=PENDING_REVIEW`, {
      credentials: "include",
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      setError(body?.error || "Failed to load pending reviews");
      setLoading(false);
      return;
    }
    setRows(body.data.results);
    setLoading(false);
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <Head>
        <title>Pending Review · RoadTest Portal</title>
      </Head>
      <AppLayout title="Pending Review" allowedRoles={["ADMIN", "PROJECT_MANAGER", "SITE_ENGINEER"]}>
        <div className="mx-auto max-w-5xl space-y-4">
          <p className="text-sm text-gray-600">
            <Link href={`/projects/${projectId}`} className="text-primary hover:underline">
              ← Back to project
            </Link>
          </p>
          <div>
            <h2 className="text-lg font-semibold text-primary">Pending review queue</h2>
            <p className="mt-1 text-sm text-gray-600">
              Lab Technician submissions waiting for Site Engineer / PM approval.
            </p>
          </div>

          {loading ? (
            <p className="text-sm text-gray-500">Loading…</p>
          ) : error ? (
            <p className="text-sm text-red-600">{error}</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-gray-600">No results pending review.</p>
          ) : (
            <div className="overflow-x-auto border border-gray-200 bg-white">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-gray-200 bg-gray-50 text-gray-600">
                  <tr>
                    <th className="px-4 py-3 font-medium">Entered</th>
                    <th className="px-4 py-3 font-medium">Technician</th>
                    <th className="px-4 py-3 font-medium">Test</th>
                    <th className="px-4 py-3 font-medium">Chainage</th>
                    <th className="px-4 py-3 font-medium">Lane</th>
                    <th className="px-4 py-3 font-medium">Calc</th>
                    <th className="px-4 py-3 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b border-gray-100 last:border-0">
                      <td className="px-4 py-3 text-xs text-gray-500">
                        {new Date(r.enteredAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">{r.enteredBy.name}</td>
                      <td className="px-4 py-3">{r.testTypeName}</td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {formatChainageRange(r.chainageFrom, r.chainageTo)}
                      </td>
                      <td className="px-4 py-3">{r.lane}</td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            r.passFail === "PASS"
                              ? "font-semibold text-emerald-700"
                              : r.passFail === "FAIL"
                                ? "font-semibold text-red-700"
                                : "text-gray-500"
                          }
                        >
                          {r.passFail || "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/projects/${projectId}/tests/${r.id}`}
                          className="text-sm font-medium text-primary hover:underline"
                        >
                          Review
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </AppLayout>
    </>
  );
}
