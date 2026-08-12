/**
 * Browser E2E: offline queue → online sync → pending review.
 * Usage: npx tsx scripts/test-offline-e2e.ts [baseUrl]
 */
import { chromium, type Page } from "playwright";

const base = process.argv[2] || "http://localhost:3005";

function assert(name: string, cond: boolean, detail = "") {
  if (!cond) {
    console.error(`FAIL: ${name} ${detail}`);
    throw new Error(name);
  }
  console.log(`PASS: ${name}`);
}

async function login(page: Page) {
  await page.goto(`${base}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.fill('input[type="email"]', "labtech@pakroad.demo");
  await page.fill('input[type="password"]', "Password123!");
  await page.click('button[type="submit"]');
  await page.waitForURL(/dashboard|projects/, { timeout: 60000 });
}

async function readQueue(page: Page) {
  return page.evaluate(async () => {
    return new Promise<any[]>((resolve) => {
      const req = indexedDB.open("roadtest-offline");
      req.onsuccess = () => {
        const db = req.result;
        if (![...db.objectStoreNames].includes("submissions")) {
          resolve([]);
          return;
        }
        const tx = db.transaction("submissions", "readonly");
        const getAll = tx.objectStore("submissions").getAll();
        getAll.onsuccess = () => resolve(getAll.result || []);
        getAll.onerror = () => resolve([]);
      };
      req.onerror = () => resolve([]);
    });
  });
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  await login(page);

  const projectsRes = await page.request.get(`${base}/api/projects`);
  const projects = await projectsRes.json();
  const projectId = projects.data.projects[0].id as string;

  await page.goto(`${base}/projects/${projectId}/tests/new`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector("select");

  const select = page.locator("select").first();
  const options = await select.locator("option").allTextContents();
  const slumpIdx = options.findIndex((t) => /slump/i.test(t));
  if (slumpIdx >= 0) await select.selectOption({ index: slumpIdx });
  await page.waitForTimeout(600);

  await context.setOffline(true);
  await page.waitForTimeout(1200); // allow poll to mark offline

  const stamp = `18+${String(100 + Math.floor(Math.random() * 80)).padStart(3, "0")}`;
  const to = stamp.replace(/\+(\d+)$/, (_, m) => `+${String(Number(m) + 25).padStart(3, "0")}`);
  await page.fill('input[placeholder="12+000"]', stamp);
  await page.fill('input[placeholder="12+050"]', to);
  await page.locator('input[type="number"]').first().fill("65");

  await page.click('button[type="submit"]');
  await page.waitForSelector("text=Saved offline", { timeout: 20000 });
  assert("queued UI shown", true);
  assert("offline indicator", (await page.locator("text=Offline").count()) > 0);

  let queue = await readQueue(page);
  assert("idb queued", queue.length >= 1, String(queue.length));

  await context.setOffline(false);
  await page.waitForTimeout(2500); // poll detects online + auto sync

  // Auto-sync may have drained; if not, open queue and click Sync
  queue = await readQueue(page);
  if (queue.length > 0) {
    await page.goto(`${base}/offline-queue`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(800);
    const syncBtn = page.getByRole("button", { name: /Sync now/i });
    await syncBtn.waitFor({ state: "visible", timeout: 10000 });
    if (await syncBtn.isEnabled()) {
      await syncBtn.click();
    } else {
      // Force sync via page evaluate if button still disabled
      await page.evaluate(async () => {
        window.dispatchEvent(new Event("online"));
      });
    }
    for (let i = 0; i < 25; i++) {
      await page.waitForTimeout(400);
      queue = await readQueue(page);
      if (queue.length === 0) break;
    }
  }
  assert("queue cleared after sync", queue.length === 0, JSON.stringify(queue));

  const cookie = (await context.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
  const listRes = await fetch(
    `${base}/api/projects/${projectId}/test-results?status=PENDING_REVIEW`,
    { headers: { Cookie: cookie } }
  );
  const listBody = await listRes.json();
  const found = (listBody.data.results as any[]).some((r) => r.chainageFrom === stamp);
  assert(
    "synced into pending review",
    found,
    JSON.stringify(listBody.data.results?.map((r: any) => r.chainageFrom))
  );

  const swCount = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return -1;
    return (await navigator.serviceWorker.getRegistrations()).length;
  });
  assert("service worker registered", swCount >= 1, String(swCount));

  await browser.close();
  console.log("\nALL OFFLINE E2E CHECKS PASSED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
