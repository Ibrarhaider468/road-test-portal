/**
 * Quick verification that Phase 1 seed data exists.
 * Run: npm run db:verify
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const company = await prisma.company.findFirst({
    where: { name: "PakRoad Materials Lab" },
    include: {
      users: { orderBy: { role: "asc" } },
      projects: true,
      testTypes: { orderBy: { name: "asc" } },
      _count: { select: { auditLogs: true } },
    },
  });

  if (!company) {
    console.error("FAIL: Demo company not found");
    process.exit(1);
  }

  const roleCount = new Set(company.users.map((u) => u.role)).size;
  const typeCount = company.testTypes.length;

  console.log("OK company:", company.name, "| plan:", company.subscriptionPlan);
  console.log(
    "OK users:",
    company.users.length,
    "| distinct roles:",
    roleCount,
    "|",
    company.users.map((u) => `${u.role}:${u.email}`).join(", ")
  );
  console.log(
    "OK projects:",
    company.projects.length,
    company.projects[0] ? `| ${company.projects[0].roadName}` : ""
  );
  console.log("OK test types:", typeCount);
  company.testTypes.forEach((t) => {
    const cfg = t.formulaConfig as { authority?: string };
    console.log(`  - ${t.name} (${t.stage}) authority=${cfg.authority ?? "?"}`);
  });
  console.log("OK audit logs:", company._count.auditLogs);

  const ok =
    company.users.length === 4 &&
    roleCount === 4 &&
    company.projects.length === 1 &&
    typeCount === 10 &&
    company._count.auditLogs >= 1;

  if (!ok) {
    console.error("FAIL: Seed counts did not match expectations");
    process.exit(1);
  }

  console.log("VERIFY PASS: schema seed looks correct");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
