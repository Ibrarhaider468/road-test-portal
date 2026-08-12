/**
 * Offline queue + sync unit tests (fake IndexedDB + mocked fetch).
 * Usage: npx tsx scripts/test-offline.ts
 */
import "fake-indexeddb/auto";

// Minimal stubs before importing app modules that touch window
(globalThis as any).window = globalThis;
Object.defineProperty(globalThis, "navigator", {
  value: { onLine: true },
  configurable: true,
});

import {
  enqueueSubmission,
  listSubmissions,
  newLocalId,
  getCachedTestTypes,
  cacheTestTypes,
} from "../lib/offline/db";
import { processOfflineQueue } from "../lib/offline/sync";
import { runCalculation } from "../lib/calculationEngine";
import { TEST_CATALOG } from "../lib/testCatalog";

function assert(name: string, cond: boolean, detail = "") {
  if (!cond) {
    console.error(`FAIL: ${name} ${detail}`);
    throw new Error(name);
  }
  console.log(`PASS: ${name}`);
}

async function main() {
  const slump = TEST_CATALOG.find((t) => t.formulaConfig.engineKey === "slump");
  assert("slump catalog", !!slump);
  const calc = runCalculation({ slumpMm: 60 }, slump!.formulaConfig);
  assert("client calc PASS", calc.status === "PASS", calc.status);

  await cacheTestTypes("co1", [
    {
      id: "tt-slump",
      name: slump!.name,
      isComposite: false,
      formulaConfig: slump!.formulaConfig,
    },
  ]);
  const cached = await getCachedTestTypes("co1");
  assert("cache test types", cached.length === 1 && cached[0].id === "tt-slump");

  const localId = newLocalId();
  await enqueueSubmission({
    id: localId,
    createdAt: Date.now(),
    projectId: "proj1",
    projectLabel: "N-5",
    payload: {
      testTypeId: "tt-slump",
      chainageFrom: "12+000",
      chainageTo: "12+025",
      lane: "CENTER",
      rawInputs: { slumpMm: 60 },
    },
    clientPreview: {
      testTypeName: "Slump Test",
      passFail: calc.status,
      messages: calc.messages,
      calculatedOutputs: { enginePassFail: calc.status },
    },
    attachments: [],
  });

  let listed = await listSubmissions();
  assert("queued pending", listed.length === 1 && listed[0].status === "pending");

  // Mock successful sync
  let postCount = 0;
  (globalThis as any).fetch = async (url: string, init?: RequestInit) => {
    if (String(url).includes("/test-results") && init?.method === "POST") {
      postCount += 1;
      return {
        ok: true,
        status: 201,
        json: async () => ({ ok: true, data: { result: { id: "srv-1" } } }),
      };
    }
    return { ok: false, status: 500, json: async () => ({ error: "unexpected" }) };
  };

  const result = await processOfflineQueue();
  assert("sync ok", result.lastResult === "ok", JSON.stringify(result));
  assert("posted once", postCount === 1);
  listed = await listSubmissions();
  assert("queue empty after sync", listed.length === 0);

  // Conflict path
  await enqueueSubmission({
    id: newLocalId(),
    createdAt: Date.now(),
    projectId: "missing-proj",
    projectLabel: "Gone Road",
    payload: {
      testTypeId: "tt-slump",
      chainageFrom: "1+000",
      chainageTo: "1+010",
      lane: "LEFT",
      rawInputs: { slumpMm: 50 },
    },
    clientPreview: {
      testTypeName: "Slump Test",
      passFail: "PASS",
      messages: [],
      calculatedOutputs: {},
    },
    attachments: [],
  });

  (globalThis as any).fetch = async () => ({
    ok: false,
    status: 404,
    json: async () => ({ error: "Project not found" }),
  });

  const conflict = await processOfflineQueue();
  assert("conflict result", conflict.lastResult === "conflict", JSON.stringify(conflict));
  listed = await listSubmissions();
  assert("conflict retained", listed.length === 1 && listed[0].status === "conflict");
  assert(
    "conflict message clear",
    /no longer available|Project/i.test(listed[0].lastError || ""),
    listed[0].lastError || ""
  );

  console.log("\nALL OFFLINE UNIT CHECKS PASSED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
