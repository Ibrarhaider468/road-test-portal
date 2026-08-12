export async function registerServiceWorker() {
  if (typeof window === "undefined") return;
  if (!("serviceWorker" in navigator)) return;

  try {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });

    navigator.serviceWorker.addEventListener("message", (event) => {
      if (event.data?.type === "ROADTEST_SYNC_QUEUE") {
        window.dispatchEvent(new CustomEvent("roadtest:sync-queue"));
      }
    });

    // Request Background Sync when supported (Chromium)
    if ("sync" in reg && navigator.onLine === false) {
      try {
        // @ts-expect-error SyncManager typings vary
        await reg.sync.register("roadtest-sync-queue");
      } catch {
        /* ignore */
      }
    }

    return reg;
  } catch (err) {
    console.warn("Service worker registration failed", err);
  }
}

export async function requestBackgroundSync() {
  if (!("serviceWorker" in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    if ("sync" in reg) {
      // @ts-expect-error SyncManager
      await reg.sync.register("roadtest-sync-queue");
    }
  } catch {
    /* ignore — page-level online listener still syncs */
  }
}
