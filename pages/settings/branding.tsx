import { FormEvent, useCallback, useEffect, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import { AppLayout } from "@/components/layout/AppLayout";
import { useAuth } from "@/contexts/AuthContext";

type BrandingPayload = {
  branding: {
    brandPrimaryColor: string | null;
    logoUrl: string | null;
    hasLogo: boolean;
  };
  enterprise: boolean;
  plan: string;
};

export default function BrandingSettingsPage() {
  const { refresh } = useAuth();
  const [data, setData] = useState<BrandingPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [color, setColor] = useState("#0F2A47");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [clearLogo, setClearLogo] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const res = await fetch("/api/company/branding", { credentials: "include" });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      setError(body?.error || "Could not load branding");
      setData(null);
      setLoading(false);
      return;
    }
    const payload = body.data as BrandingPayload;
    setData(payload);
    setColor(payload.branding.brandPrimaryColor || "#0F2A47");
    setLogoFile(null);
    setClearLogo(false);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onSave(e: FormEvent) {
    e.preventDefault();
    if (!data?.enterprise) return;
    setSaving(true);
    setError("");
    setNotice("");
    const form = new FormData();
    form.append("brandPrimaryColor", color);
    if (clearLogo) form.append("clearLogo", "true");
    if (logoFile) form.append("logo", logoFile);
    const res = await fetch("/api/company/branding", {
      method: "PATCH",
      credentials: "include",
      body: form,
    });
    const body = await res.json().catch(() => null);
    setSaving(false);
    if (!res.ok) {
      setError(body?.error || "Could not save branding");
      return;
    }
    setNotice("Branding saved. PDF reports and sidebar will use the new look.");
    await refresh();
    await load();
  }

  return (
    <>
      <Head>
        <title>Branding · RoadTest Portal</title>
      </Head>
      <AppLayout title="Branding" allowedRoles={["ADMIN"]}>
        <div className="mx-auto max-w-2xl space-y-6">
          <div>
            <h2 className="text-lg font-semibold text-primary">White-label branding</h2>
            <p className="mt-1 text-sm text-gray-600">
              Upload your company logo and set a primary brand color for PDF reports and a lightly
              themed dashboard.
            </p>
          </div>

          {loading ? (
            <p className="text-sm text-gray-500">Loading…</p>
          ) : error && !data ? (
            <p className="text-sm text-red-600">{error}</p>
          ) : data && !data.enterprise ? (
            <div className="border border-amber-200 bg-amber-50 p-5">
              <p className="text-sm font-semibold text-amber-900">Enterprise plan required</p>
              <p className="mt-2 text-sm text-amber-800">
                White-label branding is available on the Enterprise plan. Your current plan is{" "}
                {data.plan.replace(/_/g, " ")}.
              </p>
              <Link
                href="/settings/billing"
                className="mt-4 inline-block rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-600"
              >
                View billing & upgrade
              </Link>
            </div>
          ) : (
            <form onSubmit={(e) => void onSave(e)} className="space-y-5 border border-gray-200 bg-white p-5">
              {error ? (
                <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
                  {error}
                </p>
              ) : null}
              {notice ? (
                <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>
              ) : null}

              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">Primary brand color</span>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value.toUpperCase())}
                    className="h-10 w-14 cursor-pointer rounded border border-gray-300 bg-white"
                  />
                  <input
                    type="text"
                    pattern="^#([0-9A-Fa-f]{6})$"
                    value={color}
                    onChange={(e) => setColor(e.target.value.toUpperCase())}
                    className="w-36 rounded-md border border-gray-300 px-3 py-2 font-mono text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
                  />
                </div>
              </label>

              <div>
                <span className="mb-1 block text-sm font-medium text-gray-700">Company logo</span>
                {data?.branding.hasLogo && data.branding.logoUrl && !clearLogo ? (
                  <div className="mb-3 flex items-center gap-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`${data.branding.logoUrl}?t=${Date.now()}`}
                      alt="Current logo"
                      className="h-14 w-auto max-w-[180px] border border-gray-200 bg-gray-50 object-contain p-1"
                    />
                    <label className="flex items-center gap-2 text-sm text-gray-600">
                      <input
                        type="checkbox"
                        checked={clearLogo}
                        onChange={(e) => setClearLogo(e.target.checked)}
                      />
                      Remove logo
                    </label>
                  </div>
                ) : null}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    setLogoFile(e.target.files?.[0] ?? null);
                    setClearLogo(false);
                  }}
                  className="block w-full text-sm text-gray-600"
                />
                <p className="mt-1 text-xs text-gray-500">PNG, JPEG, or WebP · max 2 MB</p>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-600 disabled:opacity-60"
              >
                {saving ? "Saving…" : "Save branding"}
              </button>
            </form>
          )}
        </div>
      </AppLayout>
    </>
  );
}
