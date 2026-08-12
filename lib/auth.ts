import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { serialize, parse } from "cookie";
import type { NextApiRequest, NextApiResponse } from "next";
import type { UserRole, SubscriptionPlan } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * HARD RULE — Multi-tenant isolation:
 * Every database query in every API route MUST filter by the logged-in user's companyId.
 * Never return or mutate another tenant's rows. Prefer helpers in lib/tenant.ts.
 */

export const AUTH_COOKIE = "roadtest_token";
const SALT_ROUNDS = 12;

export type AuthTokenPayload = {
  userId: string;
  email: string;
  companyId: string;
  role: UserRole;
};

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  companyId: string;
  /** Set for CLIENT_VIEWER — the only project they may access. */
  clientProjectId: string | null;
  company: {
    id: string;
    name: string;
    logoUrl: string | null;
    brandPrimaryColor: string | null;
    subscriptionPlan: SubscriptionPlan;
  };
};

export type AuthenticatedHandler = (
  req: NextApiRequest,
  res: NextApiResponse,
  user: SessionUser
) => unknown | Promise<unknown>;

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is not set");
  }
  return secret;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}

export function signAuthToken(payload: AuthTokenPayload): string {
  const expiresIn = process.env.JWT_EXPIRES_IN || "7d";
  return jwt.sign(payload, getJwtSecret(), { expiresIn } as jwt.SignOptions);
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  return jwt.verify(token, getJwtSecret()) as AuthTokenPayload;
}

export function setAuthCookie(res: NextApiResponse, token: string): void {
  const isProduction = process.env.NODE_ENV === "production";
  res.setHeader(
    "Set-Cookie",
    serialize(AUTH_COOKIE, token, {
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    })
  );
}

export function clearAuthCookie(res: NextApiResponse): void {
  res.setHeader(
    "Set-Cookie",
    serialize(AUTH_COOKIE, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    })
  );
}

export function getAuthTokenFromRequest(req: NextApiRequest): string | null {
  const raw = req.headers.cookie;
  if (!raw) return null;
  const cookies = parse(raw);
  return cookies[AUTH_COOKIE] ?? null;
}

/**
 * Resolve the current session user from the httpOnly JWT cookie.
 * Returns null if missing/invalid/expired or user no longer exists.
 */
export async function getSessionUser(req: NextApiRequest): Promise<SessionUser | null> {
  const token = getAuthTokenFromRequest(req);
  if (!token) return null;

  try {
    const payload = verifyAuthToken(token);
    const user = await prisma.user.findFirst({
      where: {
        id: payload.userId,
        // HARD RULE: even session lookup is tenant-aware via companyId from token
        companyId: payload.companyId,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        companyId: true,
        clientProjectId: true,
        company: {
          select: {
            id: true,
            name: true,
            logoUrl: true,
            brandPrimaryColor: true,
            subscriptionPlan: true,
          },
        },
      },
    });

    if (!user) return null;

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      companyId: user.companyId,
      clientProjectId: user.clientProjectId,
      company: user.company,
    };
  } catch {
    return null;
  }
}

/** Wrap an API handler so it requires a valid authenticated session. */
export function requireAuth(handler: AuthenticatedHandler) {
  return async (req: NextApiRequest, res: NextApiResponse) => {
    const user = await getSessionUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: "Unauthorized" });
    }
    return handler(req, res, user);
  };
}

/**
 * Staff-only APIs. CLIENT_VIEWER is blocked — they must use /api/client/*.
 * Prefer this over requireAuth for all internal product routes.
 */
export function requireStaff(handler: AuthenticatedHandler) {
  return requireAuth(async (req, res, user) => {
    if (user.role === "CLIENT_VIEWER") {
      return res.status(403).json({
        ok: false,
        error: "Client viewers must use the client portal",
        code: "CLIENT_PORTAL_ONLY",
      });
    }
    return handler(req, res, user);
  });
}

/** Client portal APIs — CLIENT_VIEWER with a scoped project only. */
export function requireClientViewer(handler: AuthenticatedHandler) {
  return requireAuth(async (req, res, user) => {
    if (user.role !== "CLIENT_VIEWER" || !user.clientProjectId) {
      return res.status(403).json({
        ok: false,
        error: "Client portal access required",
        code: "CLIENT_VIEWER_REQUIRED",
      });
    }
    return handler(req, res, user);
  });
}

/** Wrap an API handler so it requires auth + one of the allowed roles. */
export function requireRole(handler: AuthenticatedHandler, allowedRoles: UserRole[]) {
  return requireStaff(async (req, res, user) => {
    if (!allowedRoles.includes(user.role)) {
      return res.status(403).json({ ok: false, error: "Forbidden" });
    }
    return handler(req, res, user);
  });
}

export function publicSessionUser(user: SessionUser) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    companyId: user.companyId,
    clientProjectId: user.clientProjectId,
    company: user.company,
  };
}
