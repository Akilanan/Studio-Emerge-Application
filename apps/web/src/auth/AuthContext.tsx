import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AuthApi, getToken, setToken } from '@/lib/api';
import type { AuthUser, Role } from '@/lib/types';

interface AuthState {
  user: AuthUser | null;
  loading: boolean;
  /** The only sign-in: user ID + password. Stores the token and adopts the session immediately. */
  loginWithPassword: (username: string, password: string) => Promise<AuthUser>;
  logout: () => void;
  hasRole: (...roles: Role[]) => boolean;
  /** Admin or Senior — may edit the four functional areas. */
  canEdit: boolean;
  isAdmin: boolean;
  /** Junior — view-only everywhere. */
  isReadOnly: boolean;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    if (!getToken()) {
      setLoading(false);
      return;
    }
    AuthApi.me()
      .then((u) => active && setUser(u))
      .catch(() => {
        setToken(null);
        if (active) setUser(null);
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  const loginWithPassword = async (username: string, password: string) => {
    const result = await AuthApi.loginWithPassword(username, password);
    setToken(result.token);
    setUser(result.user);
    return result.user;
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    location.assign('/login');
  };

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      loginWithPassword,
      logout,
      hasRole: (...roles: Role[]) => (user ? roles.includes(user.role) : false),
      canEdit: user ? user.role === 'ADMIN' || user.role === 'SENIOR' : false,
      isAdmin: user?.role === 'ADMIN',
      isReadOnly: user?.role === 'JUNIOR',
    }),
    [user, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
