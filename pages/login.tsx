import { FormEvent, useEffect, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { useAuth } from "@/contexts/AuthContext";

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const queriedNext =
    typeof router.query.next === "string" && router.query.next.startsWith("/")
      ? router.query.next
      : null;

  function homeForRole(role: string) {
    return role === "CLIENT_VIEWER" ? "/client" : "/dashboard";
  }

  useEffect(() => {
    if (!loading && user) {
      const dest =
        queriedNext &&
        (user.role === "CLIENT_VIEWER"
          ? queriedNext.startsWith("/client")
          : !queriedNext.startsWith("/client"))
          ? queriedNext
          : homeForRole(user.role);
      void router.replace(dest);
    }
  }, [user, loading, router, queriedNext]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    const result = await login(email, password);
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const role = result.user.role;
    const dest =
      queriedNext &&
      (role === "CLIENT_VIEWER"
        ? queriedNext.startsWith("/client")
        : !queriedNext.startsWith("/client"))
        ? queriedNext
        : homeForRole(role);
    void router.push(dest);
  }

  if (user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 text-sm text-gray-500">
        Redirecting…
      </div>
    );
  }

  return (
    <>
      <Head>
        <title>Login · RoadTest Portal</title>
      </Head>
      <div className="flex min-h-screen bg-gradient-to-br from-primary via-primary-700 to-primary-900">
        <div className="m-auto w-full max-w-md px-4 py-10">
          <div className="mb-8 text-center text-white">
            <div className="mb-3 inline-flex items-center gap-2">
              <span className="h-3 w-3 rounded-sm bg-accent" />
              <span className="text-2xl font-semibold tracking-tight">RoadTest Portal</span>
            </div>
            <p className="text-sm text-primary-100">Sign in to your lab workspace</p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4 rounded-lg bg-white p-6 shadow-lg">
            {error && (
              <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
                {error}
              </p>
            )}
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700">Email</span>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700">Password</span>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
              />
            </label>
            <button
              type="submit"
              disabled={submitting || loading}
              className="w-full rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-white hover:bg-accent-600 disabled:opacity-60"
            >
              {submitting ? "Signing in…" : "Sign in"}
            </button>
            <p className="text-center text-sm text-gray-600">
              New company?{" "}
              <Link href="/register" className="font-medium text-primary hover:underline">
                Create an account
              </Link>
            </p>
          </form>
        </div>
      </div>
    </>
  );
}
