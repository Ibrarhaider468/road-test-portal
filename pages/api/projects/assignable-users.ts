import { requireStaff } from "@/lib/auth";
import { byCompany } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import { ASSIGNABLE_PROJECT_ROLES } from "@/lib/projects";

/** List assignable company users (Site Engineer / Lab Technician) for project forms. */
export default requireStaff(async (_req, res, user) => {
  if (_req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const users = await prisma.user.findMany({
    where: byCompany(user, { role: { in: ASSIGNABLE_PROJECT_ROLES } }),
    orderBy: [{ role: "asc" }, { name: "asc" }],
    select: { id: true, name: true, email: true, role: true },
  });

  return res.status(200).json({ ok: true, data: { users } });
});
