import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { UserRole, SubscriptionPlan } from "@prisma/client";

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  companyId: string;
  clientProjectId: string | null;
  company: {
    id: string;
    name: string;
    logoUrl: string | null;
    brandPrimaryColor: string | null;
    subscriptionPlan: SubscriptionPlan;
  };
};

type AuthContextValue = {
  user: AuthUser | null;
  loading: boolean;
  refresh: () => Promise<AuthUser | null>;
  login: (
    email: string,
    password: string
  ) => Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }>;
  register: (input: {
    companyName: string;
    name: string;
    email: string;
    password: string;
  }) => Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

async function parseJson(res: Response) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/auth/me", { credentials: "include" });
    if (!res.ok) {
      setUser(null);
      setLoading(false);
      return null;
    }
    const body = await parseJson(res);
    const nextUser = (body?.data?.user as AuthUser | undefined) ?? null;
    setUser(nextUser);
    setLoading(false);
    return nextUser;
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const body = await parseJson(res);
    if (!res.ok) {
      return { ok: false as const, error: body?.error || "Login failed" };
    }
    const nextUser = body.data.user as AuthUser;
    setUser(nextUser);
    return { ok: true as const, user: nextUser };
  }, []);

  const register = useCallback(
    async (input: { companyName: string; name: string; email: string; password: string }) => {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const body = await parseJson(res);
      if (!res.ok) {
        return { ok: false as const, error: body?.error || "Registration failed" };
      }
      const nextUser = body.data.user as AuthUser;
      setUser(nextUser);
      return { ok: true as const, user: nextUser };
    },
    []
  );

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, refresh, login, register, logout }),
    [user, loading, refresh, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
