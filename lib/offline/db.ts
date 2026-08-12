import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { FormulaConfig, RawInputs } from "@/lib/calculationEngine";

export type QueuedAttachment = {
  name: string;
  type: string;
  size: number;
  blob: Blob;
};

export type QueuedTestSubmission = {
  id: string;
  createdAt: number;
  updatedAt: number;
  status: "pending" | "syncing" | "failed" | "conflict";
  attempts: number;
  lastError: string | null;
  projectId: string;
  projectLabel: string;
  payload: {
    testTypeId: string;
    chainageFrom: string;
    chainageTo: string;
    lane: string;
    rawInputs: RawInputs;
    supersedesId?: string;
  };
  clientPreview: {
    testTypeName: string;
    passFail: string | null;
    messages: string[];
    calculatedOutputs: Record<string, unknown>;
  };
  attachments: QueuedAttachment[];
  /** Set after successful server create (attachments may still be pending) */
  serverResultId?: string;
};

export type CachedTestType = {
  id: string;
  name: string;
  isComposite: boolean;
  formulaConfig: FormulaConfig;
};

interface RoadTestOfflineDB extends DBSchema {
  submissions: {
    key: string;
    value: QueuedTestSubmission;
    indexes: { "by-created": number; "by-status": string };
  };
  testTypes: {
    key: string;
    value: { companyKey: string; updatedAt: number; types: CachedTestType[] };
  };
  meta: {
    key: string;
    value: { key: string; value: unknown };
  };
}

const DB_NAME = "roadtest-offline";
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<RoadTestOfflineDB>> | null = null;

export function getOfflineDb() {
  if (typeof window === "undefined") {
    throw new Error("IndexedDB is only available in the browser");
  }
  if (!dbPromise) {
    dbPromise = openDB<RoadTestOfflineDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const submissions = db.createObjectStore("submissions", { keyPath: "id" });
        submissions.createIndex("by-created", "createdAt");
        submissions.createIndex("by-status", "status");
        db.createObjectStore("testTypes", { keyPath: "companyKey" });
        db.createObjectStore("meta", { keyPath: "key" });
      },
    });
  }
  return dbPromise;
}

export function newLocalId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `local_${crypto.randomUUID()}`;
  }
  return `local_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function cacheTestTypes(companyKey: string, types: CachedTestType[]) {
  const db = await getOfflineDb();
  await db.put("testTypes", { companyKey, updatedAt: Date.now(), types });
}

export async function getCachedTestTypes(companyKey: string): Promise<CachedTestType[]> {
  const db = await getOfflineDb();
  const row = await db.get("testTypes", companyKey);
  return row?.types ?? [];
}

export async function enqueueSubmission(
  item: Omit<QueuedTestSubmission, "updatedAt" | "attempts" | "lastError" | "status"> & {
    status?: QueuedTestSubmission["status"];
  }
): Promise<QueuedTestSubmission> {
  const db = await getOfflineDb();
  const row: QueuedTestSubmission = {
    ...item,
    status: item.status || "pending",
    attempts: 0,
    lastError: null,
    updatedAt: Date.now(),
  };
  await db.put("submissions", row);
  return row;
}

export async function updateSubmission(
  id: string,
  patch: Partial<QueuedTestSubmission>
): Promise<QueuedTestSubmission | null> {
  const db = await getOfflineDb();
  const existing = await db.get("submissions", id);
  if (!existing) return null;
  const next = { ...existing, ...patch, updatedAt: Date.now() };
  await db.put("submissions", next);
  return next;
}

export async function deleteSubmission(id: string) {
  const db = await getOfflineDb();
  await db.delete("submissions", id);
}

export async function listSubmissions(): Promise<QueuedTestSubmission[]> {
  const db = await getOfflineDb();
  const all = await db.getAllFromIndex("submissions", "by-created");
  return all;
}

export async function countPendingSubmissions(): Promise<number> {
  const all = await listSubmissions();
  return all.length;
}

export async function getNextPendingSubmission(): Promise<QueuedTestSubmission | null> {
  const all = await listSubmissions();
  return (
    all.find((s) => s.status === "pending" || s.status === "failed") ||
    null
  );
}
