import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiRequest, setAuthToken } from '../../shared/api/http-client';
import type { AuthSessionResponse, UserProfile } from '../../shared/types';

interface AuthContextValue {
  user: UserProfile | null;
  balanceDays: number;
  loading: boolean;
  loginWithSession: (session: AuthSessionResponse) => void;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [balanceDays, setBalanceDays] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);

  const loginWithSession = useCallback((session: AuthSessionResponse) => {
    setAuthToken(session.token);
    setUser(session.user);
    setBalanceDays(session.balanceDays);
  }, []);

  const refreshProfile = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<{ user: UserProfile; balanceDays: number }>('/auth/me');
      setUser(data.user);
      setBalanceDays(data.balanceDays);
    } catch {
      setAuthToken(null);
      setUser(null);
      setBalanceDays(0);
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest<void>('/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on sign out
    } finally {
      setAuthToken(null);
      setUser(null);
      setBalanceDays(0);
    }
  }, []);

  useEffect(() => {
    return () => {
      setAuthToken(null);
    };
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, balanceDays, loading, loginWithSession, refreshProfile, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
