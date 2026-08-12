import { useEffect } from "react";
import { useRouter } from "next/router";

/** Legacy /billing → /settings/billing */
export default function BillingRedirect() {
  const router = useRouter();
  useEffect(() => {
    void router.replace("/settings/billing");
  }, [router]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 text-sm text-gray-500">
      Redirecting to billing settings…
    </div>
  );
}
