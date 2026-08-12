import { useEffect, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { AppLayout } from "@/components/layout/AppLayout";
import { useAuth } from "@/contexts/AuthContext";

type PassFail = {
  pass: number;
  fail: number;
  total: number;
  passRatePct: number | null;
};

type ActivityItem = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  timestamp: string;
  user: { id: string; name: string; role: string } | null;
  summary: string | null;
  projectId: string | null;
};

function actionLabel(action: string) {
  switch (action) {
    case "TEST_RESULT_CREATED":
      return "Test entered";
    case "TEST_RESULT_RESUBMITTED":
      return "Test resubmitted";
    case "TEST_RESULT_APPROVED":
      return "Test approved";
    case "TEST_RESULT_REJECTED":
      return "Test rejected";
    default:
      return action.replace(/_/g, " ");
  }
}

function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="border border-gray-200 bg-white p-5">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-2 text-3xl font-semibold text-primary">{value}</p>
      {hint ? <p className="mt-1 text-xs text-gray-500">{hint}</p> : null}
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const router = useRouter();
  const forbidden = router.query.error === "forbidden";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeProjects, setActiveProjects] = useState(0);
  const [testsThisMonth, setTestsThisMonth] = useState(0);
  const [passFail, setPassFail] = useState<PassFail>({
    pass: 0,
    fail: 0,
    total: 0,
    passRatePct: null,
  });
  const [activity, setActivity] = useState<ActivityItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const res = await fetch("/api/dashboard", { credentials: "include" });
        const body = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok) {
          setError(body?.error || "Could not load dashboard");
          setLoading(false);
          return;
        }
        setActiveProjects(body.data.stats.activeProjects);
        setTestsThisMonth(body.data.stats.testsThisMonth);
        setPassFail(body.data.stats.passFail);
        setActivity(body.data.recentActivity);
        setLoading(false);
      } catch {
        if (cancelled) return;
        setError("Network error — check your connection and try again.");
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <Head>
        <title>Dashboard · RoadTest Portal</title>
      </Head>
      <AppLayout title="Dashboard">
        <div className="mx-auto max-w-6xl space-y-6">
          {forbidden && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800" role="alert">
              You do not have permission to view that page.
            </p>
          )}

          <div>
            <p className="text-sm font-medium uppercase tracking-wide text-accent">Workspace</p>
            <h2 className="mt-1 text-2xl font-semibold text-primary">
              Welcome{user ? `, ${user.name}` : ""}
            </h2>
            <p className="mt-1 text-sm text-gray-600">
              {user?.company.name} · company-wide QC overview
            </p>
          </div>

          {loading ? (
            <p className="text-sm text-gray-500">Loading dashboard…</p>
          ) : error ? (
            <p className="text-sm text-red-600">{error}</p>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard label="Active projects" value={String(activeProjects)} />
                <StatCard
                  label="Tests this month"
                  value={String(testsThisMonth)}
                  hint="Entered in the current calendar month"
                />
                <StatCard
                  label="Pass / Fail"
                  value={`${passFail.pass} / ${passFail.fail}`}
                  hint={
                    passFail.total === 0
                      ? "No scored tests yet"
                      : `${passFail.total} scored test${passFail.total === 1 ? "" : "s"}`
                  }
                />
                <StatCard
                  label="Pass rate"
                  value={passFail.passRatePct === null ? "—" : `${passFail.passRatePct}%`}
                />
              </div>

              <section className="border border-gray-200 bg-white">
                <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
                  <h3 className="text-sm font-semibold text-primary">Recent activity</h3>
                  <Link href="/projects" className="text-sm text-primary hover:underline">
                    View projects
                  </Link>
                </div>
                {activity.length === 0 ? (
                  <p className="px-5 py-8 text-sm text-gray-500">
                    No test entries or approvals yet. Enter a result from a project to get started.
                  </p>
                ) : (
                  <ul className="divide-y divide-gray-100">
                    {activity.map((item) => (
                      <li key={item.id} className="flex flex-wrap items-start justify-between gap-2 px-5 py-3">
                        <div>
                          <p className="text-sm font-medium text-gray-900">
                            {actionLabel(item.action)}
                            {item.user ? (
                              <span className="font-normal text-gray-500">
                                {" "}
                                · {item.user.name}
                              </span>
                            ) : null}
                          </p>
                          {item.summary && (
                            <p className="mt-0.5 text-sm text-gray-600">{item.summary}</p>
                          )}
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-gray-500">
                            {new Date(item.timestamp).toLocaleString("en-PK", {
                              month: "short",
                              day: "2-digit",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </p>
                          {item.projectId && item.entityId && (
                            <Link
                              href={`/projects/${item.projectId}/tests/${item.entityId}`}
                              className="text-xs text-primary hover:underline"
                            >
                              Open
                            </Link>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
      </AppLayout>
    </>
  );
}
