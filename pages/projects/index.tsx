import Head from "next/head";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { ProjectStatus, UserRole } from "@prisma/client";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProjectStatusBadge } from "@/components/projects/ProjectStatusBadge";
import { useAuth } from "@/contexts/AuthContext";
import { canEditProjects } from "@/lib/projects";

type ProjectListItem = {
  id: string;
  roadName: string;
  contractorName: string;
  chainageLabel: string;
  status: ProjectStatus;
  assignments: Array<{ user: { id: string; name: string; role: UserRole } }>;
};

export default function ProjectsPage() {
  const { user } = useAuth();
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const canEdit = user ? canEditProjects(user) : false;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/projects", { credentials: "include" });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error || "Failed to load projects");
        setLoading(false);
        return;
      }
      setProjects(body.data.projects);
      setLoading(false);
    } catch {
      setError("Network error — check your connection and try again.");
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <Head>
        <title>Projects · RoadTest Portal</title>
      </Head>
      <AppLayout title="Projects">
        <div className="mx-auto max-w-5xl">
          <div className="mb-6 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-primary">Company projects</h2>
              <p className="mt-1 text-sm text-gray-600">
                Chainage-mapped road sections for material testing &amp; QC.
              </p>
            </div>
            {canEdit && (
              <Link
                href="/projects/new"
                className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-600"
              >
                New project
              </Link>
            )}
          </div>

          {loading ? (
            <p className="text-sm text-gray-500">Loading…</p>
          ) : error ? (
            <p className="text-sm text-red-600">{error}</p>
          ) : projects.length === 0 ? (
            <p className="text-sm text-gray-600">No projects yet.</p>
          ) : (
            <div className="overflow-x-auto border border-gray-200 bg-white">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-gray-200 bg-gray-50 text-gray-600">
                  <tr>
                    <th className="px-4 py-3 font-medium">Road</th>
                    <th className="px-4 py-3 font-medium">Contractor</th>
                    <th className="px-4 py-3 font-medium">Chainage</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Assigned</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.map((p) => (
                    <tr key={p.id} className="border-b border-gray-100 last:border-0">
                      <td className="px-4 py-3">
                        <Link href={`/projects/${p.id}`} className="font-medium text-primary hover:underline">
                          {p.roadName}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-gray-600">{p.contractorName}</td>
                      <td className="px-4 py-3 font-mono text-xs text-gray-700">{p.chainageLabel}</td>
                      <td className="px-4 py-3">
                        <ProjectStatusBadge status={p.status} />
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {p.assignments.length === 0
                          ? "—"
                          : p.assignments.map((a) => a.user.name).join(", ")}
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
