const base = process.argv[2] || "http://localhost:3005";

async function main() {
  const login = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@pakroad.demo", password: "Password123!" }),
  });
  const jar = new Map<string, string>();
  for (const c of login.headers.getSetCookie?.() || []) {
    const p = c.split(";")[0];
    const i = p.indexOf("=");
    jar.set(p.slice(0, i), p.slice(i + 1));
  }
  const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");

  const createRes = await fetch(`${base}/api/projects`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      roadName: "Empty Analytics Road",
      contractorName: "None",
      chainageFrom: "0+000",
      chainageTo: "1+000",
      status: "ACTIVE",
    }),
  });
  const created = await createRes.json();
  if (!createRes.ok) throw new Error(JSON.stringify(created));
  const id = created.data.project.id as string;

  const a = await fetch(`${base}/api/projects/${id}/analytics`, {
    headers: { Cookie: cookie },
  });
  const body = await a.json();
  console.log(
    "empty project analytics",
    a.status,
    JSON.stringify(body.data.summary),
    "types",
    body.data.byTestType.length,
    "markers",
    body.data.chainageMarkers.length,
    "trend",
    body.data.trend.length
  );
  if (a.status !== 200 || body.data.summary.total !== 0) {
    throw new Error("empty project analytics failed");
  }

  await fetch(`${base}/api/projects/${id}`, {
    method: "DELETE",
    headers: { Cookie: cookie },
  });
  console.log("PASS: empty project analytics");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
