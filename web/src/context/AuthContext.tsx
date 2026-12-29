import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiClient } from '../api/client';

const AUTH_STORAGE_KEY = 'mst_admin_session_v1';

interface StoredSession {
  token: string;
  exp: number;
}

interface AuthContextValue {
  token: string | null;
  exp: number | null;
  isAdmin: boolean;
  login: (pin: string) => Promise<{ ok: boolean; error?: string; code?: string }>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function loadSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed.token || !parsed.exp || Date.now() >= parsed.exp) {
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<StoredSession | null>(() => loadSession());

  useEffect(() => {
    if (!session) return;
    const remaining = session.exp - Date.now();
    if (remaining <= 0) {
      setSession(null);
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
      return;
    }
    const timer = window.setTimeout(() => {
      setSession(null);
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
    }, Math.min(remaining, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [session]);

  const login = useCallback(async (pin: string) => {
    const res = await apiClient.login(pin);
    if (!res.ok || !res.data) {
      return {
        ok: false,
        error: res.error?.message || 'PIN tidak valid.',
        code: res.error?.code,
      };
    }
    const next: StoredSession = { token: res.data.token, exp: res.data.exp };
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(next));
    setSession(next);
    return { ok: true };
  }, []);

  const logout = useCallback(() => {
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
    setSession(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      token: session?.token ?? null,
      exp: session?.exp ?? null,
      isAdmin: Boolean(session && Date.now() < session.exp),
      login,
      logout,
    }),
    [session, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  return ctx;
}
