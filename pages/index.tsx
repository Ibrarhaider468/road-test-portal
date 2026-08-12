import { useEffect } from "react";
import { useRouter } from "next/router";

/** Legacy home route — dashboard lives at /dashboard. */
export default function HomeRedirect() {
  const router = useRouter();
  useEffect(() => {
    const q = router.asPath.includes("?") ? router.asPath.slice(router.asPath.indexOf("?")) : "";
    void router.replace(`/dashboard${q}`);
  }, [router]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 text-sm text-gray-500">
      Redirecting to dashboard…
    </div>
  );
}
