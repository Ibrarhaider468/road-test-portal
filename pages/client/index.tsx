import { useCallback, useEffect, useState } from "react";
import { ClientLayout } from "@/components/layout/ClientLayout";
import { formatChainageRange } from "@/utils/chainage";

type Summary = {
  pass: number;
  fail: number;
  total: number;
  passRatePct: number | null;
};

type Marker = {
  id: string;
  testTypeName: string;
  chainageFrom: string;
  chainageTo: string;
  lane: string;
  passFail: "PASS" | "FAIL";
  positionPct: number;
};

type ReportRow = {
  id: string;
  testTypeName: string;
  chainageLabel: string;
  lane: string;
  passFail: string | null;
  approvedAt: string | null;
  pdfUrl: string;
};

type PortalData = {
  project: {
    id: string;
    roadName: string;
    contractorName: string;
    chainageLabel: string;
    status: string;
  };
  company: { name: string; logoUrl: string | null; brandPrimaryColor: string | null };
  summary: Summary;
  chainageMarkers: Marker[];
  reports: ReportRow[];
};

export default function ClientPortalPage() {
  const [data, setData] = useState<PortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/client/project", { credentials: "include" });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error || "Could not load project status");
        setData(null);
        setLoading(false);
        return;
      }
      setData(body.data as PortalData);
      setLoading(false);
    } catch {
      setError("Network error — check your connection and try again.");
      setData(null);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <ClientLayout title="Project QC status">
      {loading ? (
        <p className="text-sm text-gray-500">Loading project status…</p>
      ) : error ? (
        <p className="text-sm text-red-600">{error}</p>
      ) : data ? (
        <div className="space-y-8">
          <section>
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Project</p>
            <h1 className="mt-1 text-2xl font-semibold text-primary">{data.project.roadName}</h1>
            <p className="mt-1 text-sm text-gray-600">
              {data.project.contractorName} · {data.project.chainageLabel} ·{" "}
              {data.project.status.replace(/_/g, " ")}
            </p>
            <p className="mt-2 text-xs text-gray-500">
              Showing approved QC results only. Pending or rejected tests are not visible here.
            </p>
          </section>

          <section className="grid gap-4 sm:grid-cols-3">
            <div className="border border-gray-200 bg-white p-5">
              <p className="text-xs uppercase tracking-wide text-gray-500">Approved PASS</p>
              <p className="mt-2 text-3xl font-semibold text-emerald-700">{data.summary.pass}</p>
            </div>
            <div className="border border-gray-200 bg-white p-5">
              <p className="text-xs uppercase tracking-wide text-gray-500">Approved FAIL</p>
              <p className="mt-2 text-3xl font-semibold text-red-700">{data.summary.fail}</p>
            </div>
            <div className="border border-gray-200 bg-white p-5">
              <p className="text-xs uppercase tracking-wide text-gray-500">Pass rate</p>
              <p className="mt-2 text-3xl font-semibold text-primary">
                {data.summary.passRatePct === null ? "—" : `${data.summary.passRatePct}%`}
              </p>
            </div>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-primary">Chainage progress</h2>
            <p className="mt-1 text-sm text-gray-600">
              Approved test locations along the project chainage.
            </p>
            <div className="relative mt-4 h-10 border border-gray-200 bg-white">
              <div className="absolute inset-x-3 top-1/2 h-1 -translate-y-1/2 rounded bg-gray-200" />
              {data.chainageMarkers.map((m) => (
                <span
                  key={m.id}
                  title={`${m.testTypeName} · ${formatChainageRange(m.chainageFrom, m.chainageTo)} · ${m.passFail}`}
                  className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white ${
                    m.passFail === "PASS" ? "bg-emerald-600" : "bg-red-600"
                  }`}
                  style={{ left: `calc(0.75rem + (100% - 1.5rem) * ${m.positionPct / 100})` }}
                />
              ))}
            </div>
            {data.chainageMarkers.length === 0 ? (
              <p className="mt-2 text-sm text-gray-500">No approved tests with chainage yet.</p>
            ) : null}
          </section>

          <section>
            <h2 className="text-lg font-semibold text-primary">Approved PDF reports</h2>
            <p className="mt-1 text-sm text-gray-600">Download official locked reports only.</p>
            {data.reports.length === 0 ? (
              <p className="mt-3 text-sm text-gray-500">No approved reports available yet.</p>
            ) : (
              <div className="mt-3 overflow-x-auto border border-gray-200 bg-white">
                <table className="min-w-full text-left text-sm">
                  <thead className="border-b border-gray-200 bg-gray-50 text-gray-600">
                    <tr>
                      <th className="px-4 py-3 font-medium">Test</th>
                      <th className="px-4 py-3 font-medium">Chainage</th>
                      <th className="px-4 py-3 font-medium">Lane</th>
                      <th className="px-4 py-3 font-medium">Result</th>
                      <th className="px-4 py-3 font-medium">Approved</th>
                      <th className="px-4 py-3 font-medium">PDF</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.reports.map((r) => (
                      <tr key={r.id} className="border-b border-gray-100 last:border-0">
                        <td className="px-4 py-3 text-gray-900">{r.testTypeName}</td>
                        <td className="px-4 py-3 text-gray-600">{r.chainageLabel}</td>
                        <td className="px-4 py-3 text-gray-600">{r.lane}</td>
                        <td className="px-4 py-3">
                          <span
                            className={
                              r.passFail === "PASS"
                                ? "font-medium text-emerald-700"
                                : r.passFail === "FAIL"
                                  ? "font-medium text-red-700"
                                  : "text-gray-500"
                            }
                          >
                            {r.passFail || "—"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-gray-500">
                          {r.approvedAt ? new Date(r.approvedAt).toLocaleDateString() : "—"}
                        </td>
                        <td className="px-4 py-3">
                          <a
                            href={r.pdfUrl}
                            className="font-medium text-accent hover:underline"
                          >
                            Download
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </ClientLayout>
  );
}
