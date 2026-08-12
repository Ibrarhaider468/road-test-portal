import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  countPendingSubmissions,
  listSubmissions,
  type QueuedTestSubmission,
} from "@/lib/offline/db";
import { processOfflineQueue } from "@/lib/offline/sync";

type OfflineContextValue = {
  online: boolean;
  queueCount: number;
  syncing: boolean;
  lastMessage: string | null;
  submissions: QueuedTestSubmission[];
  refreshQueue: () => Promise<void>;
  syncNow: () => Promise<void>;
};

const OfflineContext = createContext<OfflineContextValue | null>(null);

export function OfflineProvider({ children }: { children: ReactNode }) {
  const [online, setOnline] = useState(true);
  const [queueCount, setQueueCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [lastMessage, setLastMessage] = useState<string | null>(null);
  const [submissions, setSubmissions] = useState<QueuedTestSubmission[]>([]);
  const syncingRef = useRef(false);
  const wasOnlineRef = useRef(true);

  const refreshQueue = useCallback(async () => {
    try {
      const [count, list] = await Promise.all([countPendingSubmissions(), listSubmissions()]);
      setQueueCount(count);
      setSubmissions(list);
    } catch {
      /* IndexedDB unavailable */
    }
  }, []);

  const syncNow = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setOnline(false);
      setLastMessage("Offline — waiting for connectivity");
      return;
    }
    if (syncingRef.current) return;
    syncingRef.current = true;
    setOnline(true);
    setSyncing(true);
    try {
      const result = await processOfflineQueue();
      if (result.message) setLastMessage(result.message);
    } finally {
      syncingRef.current = false;
      setSyncing(false);
      await refreshQueue();
    }
  }, [refreshQueue]);

  useEffect(() => {
    const readOnline = () =>
      typeof navigator !== "undefined" ? navigator.onLine : true;

    setOnline(readOnline());
    wasOnlineRef.current = readOnline();
    void refreshQueue();

    const onOnline = () => {
      setOnline(true);
      setLastMessage("Back online — syncing…");
      window.setTimeout(() => {
        void syncNow();
      }, 300);
    };
    const onOffline = () => {
      setOnline(false);
      setLastMessage("You are offline. New tests will queue locally.");
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    // Poll — Playwright/CDP offline toggles don't always emit online/offline events reliably
    const poll = window.setInterval(() => {
      const nowOnline = readOnline();
      if (nowOnline !== wasOnlineRef.current) {
        wasOnlineRef.current = nowOnline;
        if (nowOnline) onOnline();
        else onOffline();
      } else {
        setOnline(nowOnline);
      }
    }, 1000);

    const periodicSync = window.setInterval(() => {
      if (readOnline()) void syncNow();
    }, 30_000);

    if (readOnline()) {
      window.setTimeout(() => void syncNow(), 500);
    }

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.clearInterval(poll);
      window.clearInterval(periodicSync);
    };
  }, [refreshQueue, syncNow]);

  const value = useMemo(
    () => ({
      online,
      queueCount,
      syncing,
      lastMessage,
      submissions,
      refreshQueue,
      syncNow,
    }),
    [online, queueCount, syncing, lastMessage, submissions, refreshQueue, syncNow]
  );

  return <OfflineContext.Provider value={value}>{children}</OfflineContext.Provider>;
}

export function useOffline() {
  const ctx = useContext(OfflineContext);
  if (!ctx) {
    throw new Error("useOffline must be used within OfflineProvider");
  }
  return ctx;
}

/** Safe optional hook when provider may be absent (e.g. login page). */
export function useOfflineOptional() {
  return useContext(OfflineContext);
}
