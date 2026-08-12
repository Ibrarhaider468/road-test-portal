import { FormEvent, useCallback, useEffect, useState } from "react";
import Head from "next/head";
import type { UserRole } from "@prisma/client";
import { AppLayout } from "@/components/layout/AppLayout";

type CompanyUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  clientProjectId: string | null;
  createdAt: string;
  clientProject: { id: string; roadName: string } | null;
};

type ProjectOption = { id: string; roadName: string };

const ROLES: UserRole[] = [
  "ADMIN",
  "PROJECT_MANAGER",
  "SITE_ENGINEER",
  "LAB_TECHNICIAN",
  "CLIENT_VIEWER",
];

export default function UsersPage() {
  const [users, setUsers] = useState<CompanyUser[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("LAB_TECHNICIAN");
  const [clientProjectId, setClientProjectId] = useState("");

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError("");
    const [usersRes, projectsRes] = await Promise.all([
      fetch("/api/users", { credentials: "include" }),
      fetch("/api/projects", { credentials: "include" }),
    ]);
    const usersBody = await usersRes.json().catch(() => null);
    const projectsBody = await projectsRes.json().catch(() => null);
    if (!usersRes.ok) {
      setError(usersBody?.error || "Failed to load users");
      setLoading(false);
      return;
    }
    setUsers(usersBody.data.users as CompanyUser[]);
    if (projectsRes.ok) {
      const list = (projectsBody.data.projects || projectsBody.data || []) as Array<{
        id: string;
        roadName: string;
      }>;
      setProjects(list.map((p) => ({ id: p.id, roadName: p.roadName })));
      if (!clientProjectId && list[0]) setClientProjectId(list[0].id);
    }
    setLoading(false);
  }, [clientProjectId]);

  useEffect(() => {
    void loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setFormError("");
    setSubmitting(true);
    const res = await fetch("/api/users", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        email,
        password,
        role,
        clientProjectId: role === "CLIENT_VIEWER" ? clientProjectId : null,
      }),
    });
    const body = await res.json().catch(() => null);
    setSubmitting(false);
    if (!res.ok) {
      setFormError(body?.error || "Could not create user");
      return;
    }
    setName("");
    setEmail("");
    setPassword("");
    setRole("LAB_TECHNICIAN");
    await loadUsers();
  }

  return (
    <>
      <Head>
        <title>Users · RoadTest Portal</title>
      </Head>
      <AppLayout title="Users" allowedRoles={["ADMIN"]}>
        <div className="mx-auto max-w-4xl space-y-8">
          <section>
            <h2 className="text-lg font-semibold text-primary">Invite / create user</h2>
            <p className="mt-1 text-sm text-gray-600">
              New users are scoped to your company automatically. Client viewers are limited to one
              project.
            </p>
            <form onSubmit={onCreate} className="mt-4 grid gap-3 sm:grid-cols-2">
              {formError && (
                <p
                  className="sm:col-span-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700"
                  role="alert"
                >
                  {formError}
                </p>
              )}
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">Name</span>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">Email</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">Temporary password</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">Role</span>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r.replace(/_/g, " ")}
                    </option>
                  ))}
                </select>
              </label>
              {role === "CLIENT_VIEWER" ? (
                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-sm font-medium text-gray-700">
                    Scoped project (required)
                  </span>
                  <select
                    required
                    value={clientProjectId}
                    onChange={(e) => setClientProjectId(e.target.value)}
                    className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
                  >
                    {projects.length === 0 ? (
                      <option value="">No projects available</option>
                    ) : (
                      projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.roadName}
                        </option>
                      ))
                    )}
                  </select>
                </label>
              ) : null}
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={submitting || (role === "CLIENT_VIEWER" && !clientProjectId)}
                  className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-600 disabled:opacity-60"
                >
                  {submitting ? "Creating…" : "Create user"}
                </button>
              </div>
            </form>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-primary">Company users</h2>
            {loading ? (
              <p className="mt-3 text-sm text-gray-500">Loading…</p>
            ) : error ? (
              <p className="mt-3 text-sm text-red-600">{error}</p>
            ) : (
              <div className="mt-3 overflow-x-auto border border-gray-200 bg-white">
                <table className="min-w-full text-left text-sm">
                  <thead className="border-b border-gray-200 bg-gray-50 text-gray-600">
                    <tr>
                      <th className="px-4 py-3 font-medium">Name</th>
                      <th className="px-4 py-3 font-medium">Email</th>
                      <th className="px-4 py-3 font-medium">Role</th>
                      <th className="px-4 py-3 font-medium">Project scope</th>
                      <th className="px-4 py-3 font-medium">Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => (
                      <tr key={u.id} className="border-b border-gray-100 last:border-0">
                        <td className="px-4 py-3 text-gray-900">{u.name}</td>
                        <td className="px-4 py-3 text-gray-600">{u.email}</td>
                        <td className="px-4 py-3 text-gray-600">{u.role.replace(/_/g, " ")}</td>
                        <td className="px-4 py-3 text-gray-600">
                          {u.role === "CLIENT_VIEWER"
                            ? u.clientProject?.roadName || "—"
                            : "—"}
                        </td>
                        <td className="px-4 py-3 text-gray-500">
                          {new Date(u.createdAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </AppLayout>
    </>
  );
}
