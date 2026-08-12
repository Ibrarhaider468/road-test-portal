import { PrismaClient } from "@prisma/client";

const p = new PrismaClient();

async function main() {
  await p.project.deleteMany({ where: { roadName: { startsWith: "Limit Test Road" } } });
  await p.user.deleteMany({ where: { email: { endsWith: "@limit.test" } } });
  await p.company.updateMany({
    where: { name: "PakRoad Materials Lab" },
    data: {
      subscriptionPlan: "PROFESSIONAL",
      subscriptionStatus: "ACTIVE",
      billingProvider: "NONE",
      stripeCustomerId: null,
      stripeSubscriptionId: null,
    },
  });
  console.log("cleaned");
}

main()
  .catch(console.error)
  .finally(() => p.$disconnect());
