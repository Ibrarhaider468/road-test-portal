import { useEffect } from "react";
import type { AppProps } from "next/app";
import { AuthProvider } from "@/contexts/AuthContext";
import { OfflineProvider, useOfflineOptional } from "@/contexts/OfflineContext";
import { registerServiceWorker } from "@/lib/pwa/registerSW";
import "@/styles/globals.css";

function PwaBootstrap() {
  const offline = useOfflineOptional();

  useEffect(() => {
    void registerServiceWorker();
  }, []);

  useEffect(() => {
    const onMsg = () => {
      void offline?.syncNow();
    };
    window.addEventListener("roadtest:sync-queue", onMsg);
    return () => window.removeEventListener("roadtest:sync-queue", onMsg);
  }, [offline]);

  return null;
}

export default function App({ Component, pageProps }: AppProps) {
  return (
    <AuthProvider>
      <OfflineProvider>
        <PwaBootstrap />
        <Component {...pageProps} />
      </OfflineProvider>
    </AuthProvider>
  );
}
