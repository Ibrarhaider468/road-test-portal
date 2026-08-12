import { FormEvent, useEffect, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import type { UserRole } from "@prisma/client";
import { AppLayout } from "@/components/layout/AppLayout";

type AssignableUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
};

export default function NewProjectPage() {
  const router = useRouter();
  const [roadName, setRoadName] = useState("");
  const [contractorName, setContractorName] = useState("");
  const [chainageFrom, setChainageFrom] = useState("");
  const [chainageTo, setChainageTo] = useState("");
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [assignable, setAssignable] = useState<AssignableUser[]>([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/projects/assignable-users", { credentials: "include" });
      const body = await res.json().catch(() => null);
      if (res.ok) setAssignable(body.data.users);
    })();
  }, []);

  function toggleAssignee(id: string) {
    setAssigneeIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    const res = await fetch("/api/projects", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        roadName,
        contractorName,
        chainageFrom,
        chainageTo,
        status: "ACTIVE",
        assigneeIds,
      }),
    });
    const body = await res.json().catch(() => null);
    setSubmitting(false);
    if (!res.ok) {
      setError(body?.error || "Could not create project");
      return;
    }
    void router.push(`/projects/${body.data.project.id}`);
  }

  return (
    <>
      <Head>
        <title>New Project · RoadTest Portal</title>
      </Head>
      <AppLayout title="New project" allowedRoles={["ADMIN", "PROJECT_MANAGER"]}>
        <div className="mx-auto max-w-2xl">
          <p className="mb-4 text-sm text-gray-600">
            <Link href="/projects" className="text-primary hover:underline">
              ← Back to projects
            </Link>
          </p>
          <form onSubmit={onSubmit} className="space-y-4 border border-gray-200 bg-white p-6">
            {error && (
              <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
                {error}
              </p>
            )}
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700">Road name</span>
              <input
                required
                value={roadName}
                onChange={(e) => setRoadName(e.target.value)}
                placeholder="N-5 National Highway — Section A"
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
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">Chainage from</span>
                <input
                  required
                  value={chainageFrom}
                  onChange={(e) => setChainageFrom(e.target.value)}
                  placeholder="0+000"
                  className="w-full rounded-md border border-gray-300 px-3 py-2 font-mono text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">Chainage to</span>
                <input
                  required
                  value={chainageTo}
                  onChange={(e) => setChainageTo(e.target.value)}
                  placeholder="5+200"
                  className="w-full rounded-md border border-gray-300 px-3 py-2 font-mono text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
                />
              </label>
            </div>
            <p className="text-xs text-gray-500">Use road engineering format, e.g. 12+000 to 18+500.</p>

            <fieldset>
              <legend className="mb-2 text-sm font-medium text-gray-700">
                Assign Site Engineers &amp; Lab Technicians
              </legend>
              {assignable.length === 0 ? (
                <p className="text-sm text-gray-500">No assignable users in your company yet.</p>
              ) : (
                <ul className="space-y-2">
                  {assignable.map((u) => (
                    <li key={u.id}>
                      <label className="flex items-center gap-2 text-sm text-gray-700">
                        <input
                          type="checkbox"
                          checked={assigneeIds.includes(u.id)}
                          onChange={() => toggleAssignee(u.id)}
                        />
                        <span>
                          {u.name}{" "}
                          <span className="text-gray-400">
                            ({u.role.replace(/_/g, " ")}) — {u.email}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </fieldset>

            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-600 disabled:opacity-60"
            >
              {submitting ? "Creating…" : "Create project"}
            </button>
          </form>
        </div>
      </AppLayout>
    </>
  );
}
