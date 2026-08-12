async function main() {
  const base = process.argv[2] || "http://localhost:3005";
  for (const path of ["/dashboard", "/projects"]) {
    const res = await fetch(`${base}${path}`);
    console.log(path, res.status);
  }
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  const project = await prisma.project.findFirst({
    where: { roadName: { contains: "N-5" } },
  });
  if (project) {
    const res = await fetch(`${base}/projects/${project.id}/analytics`);
    console.log(`/projects/${project.id}/analytics`, res.status);
  }
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
