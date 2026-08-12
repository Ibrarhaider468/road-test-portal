import { useCallback, useEffect, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AppLayout } from "@/components/layout/AppLayout";
import { ChainageBar } from "@/components/analytics/ChainageBar";

type AnalyticsPayload = {
  project: {
    id: string;
    roadName: string;
    contractorName: string;
    chainageFrom: string;
    chainageTo: string;
    status: string;
  };
  summary: {
    pass: number;
    fail: number;
    total: number;
    passRatePct: number | null;
  };
  byTestType: Array<{
    testTypeId: string;
    testTypeName: string;
    pass: number;
    fail: number;
  }>;
  trend: Array<{ date: string; pass: number; fail: number }>;
  chainageMarkers: Array<{
    id: string;
    testTypeName: string;
    chainageFrom: string;
    chainageTo: string;
    lane: string;
    passFail: "PASS" | "FAIL";
    positionPct: number;
  }>;
};

const PASS_COLOR = "#047857";
const FAIL_COLOR = "#B91C1C";

export default function ProjectAnalyticsPage() {
  const router = useRouter();
  const projectId = typeof router.query.id === "string" ? router.query.id : "";
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState<AnalyticsPayload | null>(null);

  const load = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError("");
    const res = await fetch(`/api/projects/${projectId}/analytics`, {
      credentials: "include",
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      setError(body?.error || "Could not load analytics");
      setData(null);
      setLoading(false);
      return;
    }
    setData(body.data as AnalyticsPayload);
    setLoading(false);
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const empty = data && data.summary.total === 0;

  return (
    <>
      <Head>
        <title>
          {data ? `${data.project.roadName} · Analytics` : "Analytics"} · RoadTest Portal
        </title>
      </Head>
      <AppLayout title="Project analytics">
        <div className="mx-auto max-w-6xl space-y-6">
          <p className="text-sm text-gray-600">
            <Link href={`/projects/${projectId}`} className="text-primary hover:underline">
              ← Back to project
            </Link>
          </p>

          {loading ? (
            <p className="text-sm text-gray-500">Loading analytics…</p>
          ) : error ? (
            <p className="text-sm text-red-600">{error}</p>
          ) : data ? (
            <>
              <div>
                <h2 className="text-xl font-semibold text-primary">{data.project.roadName}</h2>
                <p className="mt-1 text-sm text-gray-600">
                  {data.project.contractorName} ·{" "}
                  <span className="font-mono">
                    {data.project.chainageFrom} to {data.project.chainageTo}
                  </span>
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="border border-gray-200 bg-white p-5">
                  <p className="text-xs uppercase tracking-wide text-gray-500">Pass / Fail</p>
                  <p className="mt-2 text-2xl font-semibold text-primary">
                    {data.summary.pass} / {data.summary.fail}
                  </p>
                </div>
                <div className="border border-gray-200 bg-white p-5">
                  <p className="text-xs uppercase tracking-wide text-gray-500">Pass rate</p>
                  <p className="mt-2 text-2xl font-semibold text-primary">
                    {data.summary.passRatePct === null ? "—" : `${data.summary.passRatePct}%`}
                  </p>
                </div>
                <div className="border border-gray-200 bg-white p-5">
                  <p className="text-xs uppercase tracking-wide text-gray-500">Scored tests</p>
                  <p className="mt-2 text-2xl font-semibold text-primary">{data.summary.total}</p>
                </div>
              </div>

              {empty ? (
                <p className="border border-dashed border-gray-300 bg-white px-5 py-10 text-center text-sm text-gray-500">
                  No scored test results yet for this project. Enter and calculate tests to populate
                  charts.
                </p>
              ) : (
                <>
                  <section className="border border-gray-200 bg-white p-5">
                    <h3 className="text-sm font-semibold text-primary">Pass / fail by test type</h3>
                    <div className="mt-4 h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.byTestType} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis
                            dataKey="testTypeName"
                            tick={{ fontSize: 11, fill: "#64748B" }}
                            interval={0}
                            angle={data.byTestType.length > 4 ? -20 : 0}
                            textAnchor={data.byTestType.length > 4 ? "end" : "middle"}
                            height={data.byTestType.length > 4 ? 60 : 30}
                          />
                          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748B" }} />
                          <Tooltip />
                          <Legend />
                          <Bar dataKey="pass" name="PASS" fill={PASS_COLOR} stackId="a" />
                          <Bar dataKey="fail" name="FAIL" fill={FAIL_COLOR} stackId="a" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </section>

                  <section className="border border-gray-200 bg-white p-5">
                    <h3 className="text-sm font-semibold text-primary">
                      Pass / fail trend (last 90 days)
                    </h3>
                    <div className="mt-4 h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={data.trend} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis
                            dataKey="date"
                            tick={{ fontSize: 10, fill: "#64748B" }}
                            minTickGap={24}
                          />
                          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748B" }} />
                          <Tooltip />
                          <Legend />
                          <Line
                            type="monotone"
                            dataKey="pass"
                            name="PASS"
                            stroke={PASS_COLOR}
                            strokeWidth={2}
                            dot={false}
                          />
                          <Line
                            type="monotone"
                            dataKey="fail"
                            name="FAIL"
                            stroke={FAIL_COLOR}
                            strokeWidth={2}
                            dot={false}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </section>

                  <section className="border border-gray-200 bg-white p-5">
                    <h3 className="mb-1 text-sm font-semibold text-primary">
                      Chainage pass / fail map
                    </h3>
                    <p className="mb-4 text-xs text-gray-500">
                      Markers placed along the project chainage range (hover for details).
                    </p>
                    <ChainageBar
                      chainageFrom={data.project.chainageFrom}
                      chainageTo={data.project.chainageTo}
                      markers={data.chainageMarkers}
                    />
                  </section>
                </>
              )}
            </>
          ) : null}
        </div>
      </AppLayout>
    </>
  );
}
