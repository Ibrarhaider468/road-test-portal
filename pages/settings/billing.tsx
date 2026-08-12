import { FormEvent, useCallback, useEffect, useState } from "react";
import Head from "next/head";
import { useRouter } from "next/router";
import { AppLayout } from "@/components/layout/AppLayout";
import { useAuth } from "@/contexts/AuthContext";
import { PLAN_LIMITS, formatLimit } from "@/lib/plans";
import type { SubscriptionPlan } from "@prisma/client";

type UsagePayload = {
  usage: {
    plan: SubscriptionPlan;
    planLabel: string;
    subscriptionStatus: string;
    billingProvider: string;
    projects: { used: number; limit: number | null };
    users: { used: number; limit: number | null };
    currentPeriodEnd: string | null;
    stripeCustomerId: string | null;
  };
  stripeMockMode: boolean;
};

function UsageBar({ used, limit, label }: { used: number; limit: number | null; label: string }) {
  const pct =
    limit === null || limit === 0 ? Math.min(100, used > 0 ? 35 : 0) : Math.min(100, (used / limit) * 100);
  const over = limit !== null && used >= limit;
  return (
    <div className="border border-gray-200 bg-white p-4">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium text-gray-800">{label}</span>
        <span className={over ? "font-semibold text-red-700" : "text-gray-600"}>
          {used} of {formatLimit(limit)}
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded bg-gray-100">
        <div
          className={`h-full ${over ? "bg-red-500" : "bg-primary"}`}
          style={{ width: `${limit === null ? 8 : pct}%` }}
        />
      </div>
    </div>
  );
}

export default function BillingSettingsPage() {
  const { user, refresh } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<UsagePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");

  const [salesOpen, setSalesOpen] = useState(false);
  const [salesForm, setSalesForm] = useState({
    companyName: "",
    contactName: "",
    email: "",
    phone: "",
    message: "Interested in Enterprise plan for RoadTest Portal.",
  });
  const [salesDone, setSalesDone] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const res = await fetch("/api/billing/usage", { credentials: "include" });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      setError(body?.error || "Could not load billing");
      setData(null);
      setLoading(false);
      return;
    }
    setData(body.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (user) {
      setSalesForm((f) => ({
        ...f,
        companyName: f.companyName || user.company.name,
        contactName: f.contactName || user.name,
        email: f.email || user.email,
      }));
    }
  }, [user]);

  // Handle mock checkout return
  useEffect(() => {
    if (!router.isReady) return;
    const checkout = router.query.checkout;
    const sessionId = typeof router.query.session_id === "string" ? router.query.session_id : "";
    const mock = router.query.mock === "1";
    if (checkout === "success" && mock && sessionId) {
      void (async () => {
        const res = await fetch("/api/billing/mock-complete-checkout", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId }),
        });
        const body = await res.json().catch(() => null);
        if (res.ok) {
          setNotice(`Plan updated to ${body.data.plan} (mock checkout).`);
          await refresh();
          await load();
        } else {
          setError(body?.error || "Mock checkout completion failed");
        }
        void router.replace("/settings/billing", undefined, { shallow: true });
      })();
    } else if (checkout === "cancel") {
      setNotice("Checkout canceled.");
      void router.replace("/settings/billing", undefined, { shallow: true });
    }
  }, [router, load, refresh]);

  async function startCheckout(plan: "STARTER" | "PROFESSIONAL") {
    setBusy(plan);
    setError("");
    const res = await fetch("/api/billing/create-checkout-session", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan }),
    });
    const body = await res.json().catch(() => null);
    setBusy("");
    if (!res.ok) {
      setError(body?.error || "Could not start checkout");
      return;
    }
    if (body.data?.url) {
      window.location.href = body.data.url;
    }
  }

  async function openPortal() {
    setBusy("portal");
    setError("");
    const res = await fetch("/api/billing/portal", {
      method: "POST",
      credentials: "include",
    });
    const body = await res.json().catch(() => null);
    setBusy("");
    if (!res.ok) {
      setError(body?.error || "Could not open portal");
      return;
    }
    if (body.data?.url) window.location.href = body.data.url;
  }

  async function submitSales(e: FormEvent) {
    e.preventDefault();
    setBusy("sales");
    setError("");
    const res = await fetch("/api/billing/contact-sales", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(salesForm),
    });
    const body = await res.json().catch(() => null);
    setBusy("");
    if (!res.ok) {
      setError(body?.error || "Could not submit inquiry");
      return;
    }
    setSalesDone(true);
    setNotice("Thanks — your Enterprise inquiry was saved. Our team can follow up later.");
  }

  const usage = data?.usage;

  return (
    <>
      <Head>
        <title>Billing · RoadTest Portal</title>
      </Head>
      <AppLayout title="Billing" allowedRoles={["ADMIN"]}>
        <div className="mx-auto max-w-4xl space-y-6">
          {data?.stripeMockMode && (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Stripe is in <strong>mock mode</strong> (no real Stripe account required). Checkout and
              the customer portal use local placeholders. Connect real keys to go live.
            </p>
          )}

          {notice && (
            <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>
          )}
          {error && (
            <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
              {error}
            </p>
          )}

          {loading || !usage ? (
            <p className="text-sm text-gray-500">Loading billing…</p>
          ) : (
            <>
              <section className="border border-gray-200 bg-white p-6">
                <p className="text-xs uppercase tracking-wide text-gray-500">Current plan</p>
                <h2 className="mt-1 text-2xl font-semibold text-primary">{usage.planLabel}</h2>
                <p className="mt-1 text-sm text-gray-600">
                  Status: {usage.subscriptionStatus.replace(/_/g, " ")}
                  {usage.billingProvider !== "NONE"
                    ? ` · Provider: ${usage.billingProvider}`
                    : " · No payment provider linked"}
                </p>
                {usage.currentPeriodEnd && (
                  <p className="mt-1 text-xs text-gray-500">
                    Current period ends {new Date(usage.currentPeriodEnd).toLocaleDateString()}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy === "portal" || !usage.stripeCustomerId}
                    onClick={() => void openPortal()}
                    className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50"
                  >
                    {busy === "portal" ? "Opening…" : "Manage billing"}
                  </button>
                </div>
              </section>

              <section className="grid gap-4 sm:grid-cols-2">
                <UsageBar
                  label="Projects"
                  used={usage.projects.used}
                  limit={usage.projects.limit}
                />
                <UsageBar label="Users" used={usage.users.used} limit={usage.users.limit} />
              </section>

              <section>
                <h3 className="text-sm font-semibold text-primary">Plans</h3>
                <div className="mt-3 grid gap-4 lg:grid-cols-3">
                  {(Object.keys(PLAN_LIMITS) as SubscriptionPlan[]).map((key) => {
                    const plan = PLAN_LIMITS[key];
                    const current = usage.plan === key;
                    return (
                      <div
                        key={key}
                        className={`border p-5 ${current ? "border-accent bg-orange-50/40" : "border-gray-200 bg-white"}`}
                      >
                        <p className="text-xs uppercase tracking-wide text-gray-500">
                          {current ? "Current" : plan.selfServe ? "Self-serve" : "Sales"}
                        </p>
                        <h4 className="mt-1 text-lg font-semibold text-primary">{plan.label}</h4>
                        <p className="mt-1 text-sm text-gray-600">{plan.description}</p>
                        <ul className="mt-3 space-y-1 text-sm text-gray-700">
                          {plan.features.map((f) => (
                            <li key={f}>· {f}</li>
                          ))}
                        </ul>
                        <div className="mt-4">
                          {key === "ENTERPRISE" ? (
                            <button
                              type="button"
                              onClick={() => setSalesOpen(true)}
                              className="w-full rounded-md bg-primary px-3 py-2 text-sm font-semibold text-white hover:bg-primary-600"
                            >
                              Contact Sales
                            </button>
                          ) : current ? (
                            <p className="text-center text-xs text-gray-500">You’re on this plan</p>
                          ) : (
                            <button
                              type="button"
                              disabled={!!busy}
                              onClick={() => void startCheckout(key as "STARTER" | "PROFESSIONAL")}
                              className="w-full rounded-md bg-accent px-3 py-2 text-sm font-semibold text-white hover:bg-accent-600 disabled:opacity-60"
                            >
                              {busy === key ? "Starting…" : `Choose ${plan.label}`}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {salesOpen && (
                <section className="border border-gray-200 bg-white p-6">
                  <h3 className="text-sm font-semibold text-primary">Contact Sales — Enterprise</h3>
                  {salesDone ? (
                    <p className="mt-3 text-sm text-emerald-700">Inquiry submitted.</p>
                  ) : (
                    <form onSubmit={submitSales} className="mt-4 grid gap-3 sm:grid-cols-2">
                      <label className="block text-sm">
                        <span className="mb-1 block font-medium">Company</span>
                        <input
                          required
                          className="w-full rounded-md border border-gray-300 px-3 py-2"
                          value={salesForm.companyName}
                          onChange={(e) =>
                            setSalesForm((f) => ({ ...f, companyName: e.target.value }))
                          }
                        />
                      </label>
                      <label className="block text-sm">
                        <span className="mb-1 block font-medium">Your name</span>
                        <input
                          required
                          className="w-full rounded-md border border-gray-300 px-3 py-2"
                          value={salesForm.contactName}
                          onChange={(e) =>
                            setSalesForm((f) => ({ ...f, contactName: e.target.value }))
                          }
                        />
                      </label>
                      <label className="block text-sm">
                        <span className="mb-1 block font-medium">Email</span>
                        <input
                          required
                          type="email"
                          className="w-full rounded-md border border-gray-300 px-3 py-2"
                          value={salesForm.email}
                          onChange={(e) => setSalesForm((f) => ({ ...f, email: e.target.value }))}
                        />
                      </label>
                      <label className="block text-sm">
                        <span className="mb-1 block font-medium">Phone (optional)</span>
                        <input
                          className="w-full rounded-md border border-gray-300 px-3 py-2"
                          value={salesForm.phone}
                          onChange={(e) => setSalesForm((f) => ({ ...f, phone: e.target.value }))}
                        />
                      </label>
                      <label className="block text-sm sm:col-span-2">
                        <span className="mb-1 block font-medium">Message</span>
                        <textarea
                          required
                          rows={4}
                          className="w-full rounded-md border border-gray-300 px-3 py-2"
                          value={salesForm.message}
                          onChange={(e) =>
                            setSalesForm((f) => ({ ...f, message: e.target.value }))
                          }
                        />
                      </label>
                      <div className="flex gap-2 sm:col-span-2">
                        <button
                          type="submit"
                          disabled={busy === "sales"}
                          className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-600 disabled:opacity-60"
                        >
                          {busy === "sales" ? "Sending…" : "Submit inquiry"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSalesOpen(false)}
                          className="rounded-md border border-gray-300 px-4 py-2 text-sm"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </AppLayout>
    </>
  );
}
