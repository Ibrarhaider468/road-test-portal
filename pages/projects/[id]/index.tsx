import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import type { ProjectStatus, UserRole } from "@prisma/client";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProjectStatusBadge } from "@/components/projects/ProjectStatusBadge";
import { useAuth } from "@/contexts/AuthContext";
import { canEditProjects } from "@/lib/projects";
import { formatChainageRange } from "@/utils/chainage";

type ProjectDetail = {
  id: string;
  roadName: string;
  contractorName: string;
  chainageFrom: string;
  chainageTo: string;
  chainageLabel: string;
  status: ProjectStatus;
  testResultCount: number;
  assignments: Array<{
    id: string;
    userId: string;
    user: { id: string; name: string; email: string; role: UserRole };
  }>;
};

type AssignableUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
};

type TestResultRow = {
  id: string;
  testTypeId: string;
  testTypeName: string;
  chainageFrom: string;
  chainageTo: string;
  lane: string;
  status: string;
  passFail: string | null;
  enteredAt: string;
  enteredBy: { name: string };
};

type TestTypeOption = { id: string; name: string };

const STATUSES: ProjectStatus[] = ["PLANNING", "ACTIVE", "ON_HOLD", "COMPLETED", "ARCHIVED"];

export default function ProjectDetailPage() {
  const router = useRouter();
  const { user } = useAuth();
  const projectId = typeof router.query.id === "string" ? router.query.id : "";
  const canEdit = user ? canEditProjects(user) : false;

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [assignable, setAssignable] = useState<AssignableUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const [roadName, setRoadName] = useState("");
  const [contractorName, setContractorName] = useState("");
  const [chainageFrom, setChainageFrom] = useState("");
  const [chainageTo, setChainageTo] = useState("");
  const [status, setStatus] = useState<ProjectStatus>("PLANNING");
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);

  const [results, setResults] = useState<TestResultRow[]>([]);
  const [testTypes, setTestTypes] = useState<TestTypeOption[]>([]);
  const [filterType, setFilterType] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterPassFail, setFilterPassFail] = useState("");
  const [resultsLoading, setResultsLoading] = useState(false);
  const [fullReportLoading, setFullReportLoading] = useState(false);
  const [reportError, setReportError] = useState("");

  const load = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError("");
    const res = await fetch(`/api/projects/${projectId}`, { credentials: "include" });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      setError(body?.error || "Project not found");
      setProject(null);
      setLoading(false);
      return;
    }
    const p = body.data.project as ProjectDetail;
    setProject(p);
    setRoadName(p.roadName);
    setContractorName(p.contractorName);
    setChainageFrom(p.chainageFrom);
    setChainageTo(p.chainageTo);
    setStatus(p.status);
    setAssigneeIds(p.assignments.map((a) => a.userId));
    setLoading(false);
  }, [projectId]);

  const loadResults = useCallback(async () => {
    if (!projectId) return;
    setResultsLoading(true);
    const params = new URLSearchParams();
    if (filterType) params.set("testTypeId", filterType);
    if (filterStatus) params.set("status", filterStatus);
    if (filterPassFail) params.set("passFail", filterPassFail);
    const qs = params.toString();
    const res = await fetch(`/api/projects/${projectId}/test-results${qs ? `?${qs}` : ""}`, {
      credentials: "include",
    });
    const body = await res.json().catch(() => null);
    if (res.ok) setResults(body.data.results);
    setResultsLoading(false);
  }, [projectId, filterType, filterStatus, filterPassFail]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadResults();
  }, [loadResults]);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/test-types", { credentials: "include" });
      const body = await res.json().catch(() => null);
      if (res.ok) {
        setTestTypes(
          (
            body.data.testTypes as Array<{
              id: string;
              name: string;
              formulaConfig?: { engineKey?: string };
            }>
          )
            .filter((t) => t.formulaConfig?.engineKey)
            .map((t) => ({ id: t.id, name: t.name }))
        );
      }
    })();
  }, []);

  useEffect(() => {
    if (!canEdit) return;
    void (async () => {
      const res = await fetch("/api/projects/assignable-users", { credentials: "include" });
      const body = await res.json().catch(() => null);
      if (res.ok) setAssignable(body.data.users);
    })();
  }, [canEdit]);

  const summary = useMemo(() => {
    let pass = 0;
    let fail = 0;
    for (const r of results) {
      if (r.passFail === "PASS") pass += 1;
      if (r.passFail === "FAIL") fail += 1;
    }
    return { pass, fail, total: results.length };
  }, [results]);

  function toggleAssignee(id: string) {
    setAssigneeIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function onSave(e: FormEvent) {
    e.preventDefault();
    if (!projectId) return;
    setFormError("");
    setSaving(true);
    const res = await fetch(`/api/projects/${projectId}`, {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        roadName,
        contractorName,
        chainageFrom,
        chainageTo,
        status,
        assigneeIds,
      }),
    });
    const body = await res.json().catch(() => null);
    setSaving(false);
    if (!res.ok) {
      setFormError(body?.error || "Could not save project");
      return;
    }
    setProject(body.data.project);
    setEditing(false);
  }

  async function onDelete() {
    if (!projectId || !confirm("Delete this project? This cannot be undone.")) return;
    const res = await fetch(`/api/projects/${projectId}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (res.ok) void router.push("/projects");
  }

  async function downloadFullReport() {
    if (!projectId) return;
    setFullReportLoading(true);
    setReportError("");
    try {
      const res = await fetch(`/api/projects/${projectId}/reports`, { credentials: "include" });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setReportError(body?.error || "Could not generate full report");
        setFullReportLoading(false);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `full-project-report.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setReportError("Download failed");
    }
    setFullReportLoading(false);
  }

  return (
    <>
      <Head>
        <title>{project ? `${project.roadName} · Projects` : "Project"} · RoadTest Portal</title>
      </Head>
      <AppLayout title="Project">
        <div className="mx-auto max-w-5xl space-y-6">
          <p className="text-sm text-gray-600">
            <Link href="/projects" className="text-primary hover:underline">
              ← Back to projects
            </Link>
          </p>

          {loading ? (
            <p className="text-sm text-gray-500">Loading…</p>
          ) : error ? (
            <p className="text-sm text-red-600">{error}</p>
          ) : project ? (
            <>
              <section className="border border-gray-200 bg-white p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="mb-2">
                      <ProjectStatusBadge status={project.status} />
                    </div>
                    <h2 className="text-xl font-semibold text-primary">{project.roadName}</h2>
                    <p className="mt-1 text-sm text-gray-600">{project.contractorName}</p>
                    <p className="mt-2 font-mono text-sm text-gray-800">{project.chainageLabel}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={`/projects/${project.id}/tests/new`}
                      className="rounded-md bg-accent px-3 py-1.5 text-sm font-semibold text-white hover:bg-accent-600"
                    >
                      Enter test result
                    </Link>
                    <Link
                      href={`/projects/${project.id}/review`}
                      className="rounded-md border border-primary px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary-50"
                    >
                      Pending review
                    </Link>
                    <Link
                      href={`/projects/${project.id}/analytics`}
                      className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-50"
                    >
                      Analytics
                    </Link>
                    <button
                      type="button"
                      onClick={() => void downloadFullReport()}
                      disabled={fullReportLoading}
                      className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-60"
                    >
                      {fullReportLoading ? "Generating…" : "Generate Full Report"}
                    </button>
                    {canEdit && !editing && (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditing(true)}
                          className="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDelete()}
                          className="rounded-md border border-red-200 px-3 py-1.5 text-sm text-red-700 hover:bg-red-50"
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {reportError && (
                <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{reportError}</p>
              )}

                {!editing && (
                  <div className="mt-6">
                    <h3 className="text-sm font-semibold text-gray-800">Assigned team</h3>
                    {project.assignments.length === 0 ? (
                      <p className="mt-2 text-sm text-gray-500">
                        No Site Engineers or Lab Technicians assigned.
                      </p>
                    ) : (
                      <ul className="mt-2 space-y-1 text-sm text-gray-700">
                        {project.assignments.map((a) => (
                          <li key={a.id}>
                            {a.user.name}{" "}
                            <span className="text-gray-400">({a.user.role.replace(/_/g, " ")})</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {editing && (
                  <form onSubmit={onSave} className="mt-6 space-y-4 border-t border-gray-100 pt-6">
                    {formError && (
                      <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</p>
                    )}
                    <label className="block">
                      <span className="mb-1 block text-sm font-medium text-gray-700">Road name</span>
                      <input
                        required
                        value={roadName}
                        onChange={(e) => setRoadName(e.target.value)}
                        className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-sm font-medium text-gray-700">Contractor</span>
                      <input
                        required
                        value={contractorName}
                        onChange={(e) => setContractorName(e.target.value)}
                        className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
                      />
                    </label>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <label className="block">
                        <span className="mb-1 block text-sm font-medium text-gray-700">From</span>
                        <input
                          required
                          value={chainageFrom}
                          onChange={(e) => setChainageFrom(e.target.value)}
                          className="w-full rounded-md border border-gray-300 px-3 py-2 font-mono text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-sm font-medium text-gray-700">To</span>
                        <input
                          required
                          value={chainageTo}
                          onChange={(e) => setChainageTo(e.target.value)}
                          className="w-full rounded-md border border-gray-300 px-3 py-2 font-mono text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-sm font-medium text-gray-700">Status</span>
                        <select
                          value={status}
                          onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
                        >
                          {STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s.replace(/_/g, " ")}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <fieldset>
                      <legend className="mb-2 text-sm font-medium text-gray-700">Assignments</legend>
                      <ul className="space-y-2">
                        {assignable.map((u) => (
                          <li key={u.id}>
                            <label className="flex items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                checked={assigneeIds.includes(u.id)}
                                onChange={() => toggleAssignee(u.id)}
                              />
                              {u.name} ({u.role.replace(/_/g, " ")})
                            </label>
                          </li>
                        ))}
                      </ul>
                    </fieldset>
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={saving}
                        className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-600 disabled:opacity-60"
                      >
                        {saving ? "Saving…" : "Save changes"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(false);
                          setFormError("");
                          void load();
                        }}
                        className="rounded-md border border-gray-300 px-4 py-2 text-sm text-gray-700"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </section>

              <div className="grid gap-6 md:grid-cols-3">
                <section className="border border-gray-200 bg-white p-6 md:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
                      Test Results
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      <select
                        value={filterType}
                        onChange={(e) => setFilterType(e.target.value)}
                        className="rounded border border-gray-300 px-2 py-1 text-xs"
                      >
                        <option value="">All test types</option>
                        {testTypes.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={filterStatus}
                        onChange={(e) => setFilterStatus(e.target.value)}
                        className="rounded border border-gray-300 px-2 py-1 text-xs"
                      >
                        <option value="">All workflow statuses</option>
                        <option value="PENDING_REVIEW">Pending review</option>
                        <option value="APPROVED">Approved</option>
                        <option value="REJECTED">Rejected</option>
                      </select>
                      <select
                        value={filterPassFail}
                        onChange={(e) => setFilterPassFail(e.target.value)}
                        className="rounded border border-gray-300 px-2 py-1 text-xs"
                      >
                        <option value="">All calc results</option>
                        <option value="PASS">PASS</option>
                        <option value="FAIL">FAIL</option>
                      </select>
                    </div>
                  </div>

                  {resultsLoading ? (
                    <p className="mt-4 text-sm text-gray-500">Loading results…</p>
                  ) : results.length === 0 ? (
                    <p className="mt-4 text-sm text-gray-600">No test results yet for this filter.</p>
                  ) : (
                    <div className="mt-4 overflow-x-auto">
                      <table className="min-w-full text-left text-sm">
                        <thead className="border-b border-gray-200 text-gray-500">
                          <tr>
                            <th className="py-2 pr-3 font-medium">Chainage</th>
                            <th className="py-2 pr-3 font-medium">Test</th>
                            <th className="py-2 pr-3 font-medium">Lane</th>
                            <th className="py-2 pr-3 font-medium">Calc</th>
                            <th className="py-2 font-medium">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {results.map((r) => (
                            <tr key={r.id} className="border-b border-gray-100 last:border-0">
                              <td className="py-2 pr-3 font-mono text-xs">
                                {formatChainageRange(r.chainageFrom, r.chainageTo)}
                              </td>
                              <td className="py-2 pr-3">
                                <Link
                                  href={`/projects/${projectId}/tests/${r.id}`}
                                  className="text-primary hover:underline"
                                >
                                  {r.testTypeName}
                                </Link>
                              </td>
                              <td className="py-2 pr-3">{r.lane}</td>
                              <td className="py-2 pr-3">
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
                              <td className="py-2 text-xs text-gray-600">
                                {r.status.replace(/_/g, " ")}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                <section className="border border-gray-200 bg-white p-6">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
                    Pass / Fail Summary
                  </h3>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-center">
                    <div className="rounded-md bg-emerald-50 px-3 py-4">
                      <p className="text-2xl font-semibold text-emerald-700">{summary.pass}</p>
                      <p className="text-xs uppercase tracking-wide text-emerald-800">Pass</p>
                    </div>
                    <div className="rounded-md bg-red-50 px-3 py-4">
                      <p className="text-2xl font-semibold text-red-700">{summary.fail}</p>
                      <p className="text-xs uppercase tracking-wide text-red-800">Fail</p>
                    </div>
                  </div>
                  <p className="mt-3 text-xs text-gray-400">
                    Based on current filter ({summary.total} results).
                  </p>
                </section>
              </div>
            </>
          ) : null}
        </div>
      </AppLayout>
    </>
  );
}
