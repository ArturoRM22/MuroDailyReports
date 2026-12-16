import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { api, ApiError } from "../api/client";
import type { User } from "../types";

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // Rehydrate on reload: the session cookie survives, the JS state doesn't.
  useEffect(() => {
    let alive = true;
    api<User>("/users/me/")
      .then((me) => { if (alive) setUser(me); })
      .catch((err) => {
        // 403 just means "not logged in"; anything else is worth a console look.
        if (!(err instanceof ApiError && (err.status === 403 || err.status === 401))) {
          console.error(err);
        }
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const me = await api<User>("/auth/login/", { method: "POST", body: { username, password } });
    setUser(me);
  }, []);

  const logout = useCallback(async () => {
    await api<void>("/auth/logout/", { method: "POST" });
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, logout }),
    [user, loading, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de AuthProvider");
  return ctx;
}