import { requireAuth, publicSessionUser } from "@/lib/auth";

export default requireAuth(async (_req, res, user) => {
  return res.status(200).json({ ok: true, data: { user: publicSessionUser(user) } });
});
