import type { Prisma, PrismaClient } from "@prisma/client";
import { Prisma as PrismaNS } from "@prisma/client";
import { TEST_CATALOG } from "@/lib/testCatalog";

type Db = PrismaClient | Prisma.TransactionClient;

/** Seed the standard test library for a newly registered company. */
export async function seedCompanyTestCatalog(db: Db, companyId: string): Promise<number> {
  let created = 0;
  for (const entry of TEST_CATALOG) {
    const existing = await db.testType.findFirst({
      where: { companyId, name: entry.name },
      select: { id: true },
    });
    if (existing) continue;
    await db.testType.create({
      data: {
        companyId,
        name: entry.name,
        stage: entry.stage,
        unit: entry.unit,
        secondaryUnit: entry.secondaryUnit,
        isComposite: entry.isComposite,
        formulaConfig: entry.formulaConfig as unknown as PrismaNS.InputJsonValue,
      },
    });
    created += 1;
  }
  return created;
}
