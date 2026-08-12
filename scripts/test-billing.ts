/**
 * Phase 10 billing tests — no real Stripe account required.
 * Usage: npx tsx scripts/test-billing.ts [baseUrl]
 */
import { prisma } from "../lib/prisma";
import {
  buildMockCheckoutCompletedEvent,
  normalizeStripeLikeEvent,
} from "../lib/payments/stripeProvider";
import { applySubscriptionEvent } from "../lib/payments/applySubscriptionEvent";

const base = process.argv[2] || "http://localhost:3005";

type Jar = Map<string, string>;

function storeCookies(jar: Jar, res: Response) {
  const raw = res.headers.getSetCookie?.() ?? [];
  for (const c of raw) {
    const [pair] = c.split(";");
    const idx = pair.indexOf("=");
    if (idx > 0) jar.set(pair.slice(0, idx), pair.slice(idx + 1));
  }
}

function cookieHeader(jar: Jar) {
  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

async function api(jar: Jar, method: string, pathName: string, body?: unknown) {
  const res = await fetch(`${base}${pathName}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(jar.size ? { Cookie: cookieHeader(jar) } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  storeCookies(jar, res);
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* ignore */
  }
  return { status: res.status, json, text };
}

function assert(name: string, cond: boolean, detail = "") {
  if (!cond) {
    console.error(`FAIL: ${name} ${detail}`);
    throw new Error(name);
  }
  console.log(`PASS: ${name}`);
}

async function main() {
  // ── Unit: webhook apply without HTTP ──
  const company = await prisma.company.findFirst({
    where: { name: "PakRoad Materials Lab" },
  });
  assert("demo company", !!company);
  const originalPlan = company!.subscriptionPlan;

  await prisma.company.update({
    where: { id: company!.id },
    data: {
      subscriptionPlan: "STARTER",
      subscriptionStatus: "ACTIVE",
      billingProvider: "NONE",
      stripeCustomerId: null,
      stripeSubscriptionId: null,
    },
  });

  const evt = buildMockCheckoutCompletedEvent({
    companyId: company!.id,
    plan: "PROFESSIONAL",
  });
  const normalized = normalizeStripeLikeEvent(evt.type, evt.data.object);
  const applied = await applySubscriptionEvent(normalized, "STRIPE");
  assert("apply checkout event", applied.ok === true && !("error" in applied && applied.error));
  if (applied.ok && !applied.skipped) {
    assert("plan became PROFESSIONAL", applied.company.subscriptionPlan === "PROFESSIONAL");
    assert("status ACTIVE", applied.company.subscriptionStatus === "ACTIVE");
    assert("stripe customer set", !!applied.company.stripeCustomerId);
  }

  // Cancel → back to Starter
  const cancelNorm = normalizeStripeLikeEvent("customer.subscription.deleted", {
    id: evt.data.object.subscription,
    customer: evt.data.object.customer,
    metadata: { companyId: company!.id },
    status: "canceled",
  });
  const canceled = await applySubscriptionEvent(cancelNorm, "STRIPE");
  assert("cancel ok", canceled.ok && !canceled.skipped);
  if (canceled.ok && !canceled.skipped) {
    assert("canceled → STARTER", canceled.company.subscriptionPlan === "STARTER");
    assert("canceled status", canceled.company.subscriptionStatus === "CANCELED");
  }

  // ── HTTP: webhook mock ──
  const wh = await fetch(`${base}/api/billing/webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      buildMockCheckoutCompletedEvent({ companyId: company!.id, plan: "STARTER" })
    ),
  });
  const whBody = await wh.json();
  assert("webhook mock HTTP", wh.status === 200 && whBody.ok, JSON.stringify(whBody));

  // Reset to STARTER for limit tests
  await prisma.company.update({
    where: { id: company!.id },
    data: {
      subscriptionPlan: "STARTER",
      subscriptionStatus: "ACTIVE",
      billingProvider: "STRIPE",
    },
  });

  const jar: Jar = new Map();
  let r = await api(jar, "POST", "/api/auth/login", {
    email: "admin@pakroad.demo",
    password: "Password123!",
  });
  assert("login admin", r.status === 200, r.text);

  r = await api(jar, "GET", "/api/billing/usage");
  assert("usage status", r.status === 200, r.text);
  assert("usage plan STARTER", r.json.data.usage.plan === "STARTER", JSON.stringify(r.json.data.usage));
  assert("usage has project counts", typeof r.json.data.usage.projects.used === "number");
  assert("usage mock flag", r.json.data.stripeMockMode === true);
  console.log("  usage:", JSON.stringify(r.json.data.usage));

  // Project limit: Starter max 2
  const projectCount = await prisma.project.count({ where: { companyId: company!.id } });
  const toCreate = Math.max(0, 2 - projectCount);
  const createdIds: string[] = [];
  for (let i = 0; i < toCreate; i++) {
    r = await api(jar, "POST", "/api/projects", {
      roadName: `Limit Test Road ${Date.now()}-${i}`,
      contractorName: "Limit Co",
      chainageFrom: "0+000",
      chainageTo: "1+000",
      status: "ACTIVE",
    });
    assert(`create project slot ${i + 1}`, r.status === 201, r.text);
    createdIds.push(r.json.data.project.id);
  }

  r = await api(jar, "POST", "/api/projects", {
    roadName: `Over Limit ${Date.now()}`,
    contractorName: "Limit Co",
    chainageFrom: "0+000",
    chainageTo: "1+000",
    status: "ACTIVE",
  });
  assert("project limit blocked", r.status === 403, r.text);
  assert(
    "friendly project limit message",
    /allows up to 2 projects/i.test(r.json?.error || ""),
    r.json?.error
  );
  assert("plan limit code", r.json?.code === "PLAN_LIMIT_PROJECTS");

  // User limit: Starter max 5
  const userCount = await prisma.user.count({ where: { companyId: company!.id } });
  const usersToCreate = Math.max(0, 5 - userCount);
  const createdUserIds: string[] = [];
  for (let i = 0; i < usersToCreate; i++) {
    r = await api(jar, "POST", "/api/users", {
      name: `Seat ${i}`,
      email: `seat-${Date.now()}-${i}@limit.test`,
      password: "Password123!",
      role: "LAB_TECHNICIAN",
    });
    assert(`create user seat ${i + 1}`, r.status === 201, r.text);
    createdUserIds.push(r.json.data.user.id);
  }

  r = await api(jar, "POST", "/api/users", {
    name: "Over Seat",
    email: `over-${Date.now()}@limit.test`,
    password: "Password123!",
    role: "LAB_TECHNICIAN",
  });
  assert("user limit blocked", r.status === 403, r.text);
  assert(
    "friendly user limit message",
    /allows up to 5 users/i.test(r.json?.error || ""),
    r.json?.error
  );

  // Checkout session (mock)
  r = await api(jar, "POST", "/api/billing/create-checkout-session", {
    plan: "PROFESSIONAL",
  });
  assert("checkout session", r.status === 200 && r.json.data.url, r.text);
  assert("checkout mock", r.json.data.mock === true);
  const sessionId = r.json.data.sessionId as string;

  r = await api(jar, "POST", "/api/billing/mock-complete-checkout", { sessionId });
  assert("mock complete", r.status === 200 && r.json.data.plan === "PROFESSIONAL", r.text);

  // Contact sales
  r = await api(jar, "POST", "/api/billing/contact-sales", {
    companyName: "PakRoad Materials Lab",
    contactName: "Ayesha Khan",
    email: "admin@pakroad.demo",
    phone: "+92-300-0000000",
    message: "Need Enterprise for multi-province rollout.",
  });
  assert("contact sales", r.status === 201 && r.json.data.inquiry.id, r.text);
  const inquiryId = r.json.data.inquiry.id as string;
  const inquiry = await prisma.salesInquiry.findUnique({ where: { id: inquiryId } });
  assert("inquiry persisted", !!inquiry && inquiry.status === "pending");

  // Usage page numbers after upgrade
  r = await api(jar, "GET", "/api/billing/usage");
  assert("usage after upgrade", r.json.data.usage.plan === "PROFESSIONAL");
  assert("unlimited projects", r.json.data.usage.projects.limit === null);

  // Cleanup extras + restore original plan
  if (createdIds.length) {
    await prisma.project.deleteMany({ where: { id: { in: createdIds } } });
  }
  if (createdUserIds.length) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  await prisma.salesInquiry.delete({ where: { id: inquiryId } }).catch(() => undefined);
  await prisma.company.update({
    where: { id: company!.id },
    data: {
      subscriptionPlan: originalPlan,
      subscriptionStatus: "ACTIVE",
      billingProvider: "NONE",
      stripeCustomerId: null,
      stripeSubscriptionId: null,
    },
  });

  console.log("\nALL BILLING CHECKS PASSED (no real Stripe account used)");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
