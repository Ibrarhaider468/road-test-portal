/**
 * Upsert engine-ready TestTypes for every company (or a single companyId).
 * Run: npx tsx scripts/sync-test-catalog.ts
 */
import { PrismaClient } from "@prisma/client";
import { TEST_CATALOG } from "../lib/testCatalog";
import { seedCompanyTestCatalog } from "../lib/seedCompanyCatalog";

const prisma = new PrismaClient();

async function main() {
  const companies = await prisma.company.findMany({ select: { id: true, name: true } });
  if (companies.length === 0) {
    console.log("No companies found — nothing to sync");
    return;
  }

  for (const company of companies) {
    console.log(`Syncing catalog for ${company.name}...`);
    for (const entry of TEST_CATALOG) {
      const existing = await prisma.testType.findFirst({
        where: { companyId: company.id, name: entry.name },
        select: { id: true },
      });

      if (existing) {
        await prisma.testType.update({
          where: { id: existing.id },
          data: {
            stage: entry.stage,
            unit: entry.unit,
            secondaryUnit: entry.secondaryUnit,
            isComposite: entry.isComposite,
            formulaConfig: entry.formulaConfig,
          },
        });
        console.log(`  updated: ${entry.name}`);
      } else {
        console.log(`  creating: ${entry.name}`);
      }
    }
    const created = await seedCompanyTestCatalog(prisma, company.id);
    if (created > 0) console.log(`  newly created: ${created}`);
  }
  console.log("Catalog sync complete");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
