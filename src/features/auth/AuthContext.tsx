import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  apiRequest,
  ApiRequestError,
  getAuthToken,
  getUserFriendlyErrorMessage,
  isRememberMeEnabled,
  loadCsrfToken,
  setAuthToken,
} from '../../shared/api/http-client';
import type { AuthSessionResponse, UserProfile } from '../../shared/types';

interface AuthContextValue {
  user: UserProfile | null;
  balanceDays: number;
  loading: boolean;
  authError: string | null;
  loginWithSession: (session: AuthSessionResponse, rememberMe: boolean) => void;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [balanceDays, setBalanceDays] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const loginWithSession = useCallback((session: AuthSessionResponse, rememberMe: boolean) => {
    setAuthToken(session.token, rememberMe);
    setAuthError(null);
    setUser(session.user);
    setBalanceDays(session.balanceDays);
  }, []);

  const refreshProfile = useCallback(async () => {
    setAuthError(null);
    try {
      const data = await apiRequest<{ user: UserProfile; balanceDays: number }>('/auth/me');
      setUser(data.user);
      setBalanceDays(data.balanceDays);
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401) {
        setAuthToken(null);
        setUser(null);
        setBalanceDays(0);
      } else {
        setAuthError(getUserFriendlyErrorMessage(error));
      }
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
      setAuthError(null);
    }
  }, []);

  useEffect(() => {
    void loadCsrfToken();
    if (getAuthToken()) {
      void refreshProfile();
    } else {
      setLoading(false);
    }
  }, [refreshProfile]);

  const authToken = getAuthToken();
  const rememberMe = isRememberMeEnabled();

  // Les sessions temporaires sont fermées après 30 minutes d'inactivité.
  useEffect(() => {
    if (!authToken || rememberMe) {
      return;
    }
    const INACTIVITY_LIMIT = 30 * 60 * 1000; // 30 minutes
    let lastActivity = Date.now();

    const resetActivity = () => {
      lastActivity = Date.now();
    };

    const checkActivity = () => {
      if (Date.now() - lastActivity > INACTIVITY_LIMIT) {
        logout();
      }
    };

    const events = ['mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((event) => {
      window.addEventListener(event, resetActivity, true);
    });

    const interval = setInterval(checkActivity, 60_000);
    return () => {
      events.forEach((event) => {
        window.removeEventListener(event, resetActivity, true);
      });
      clearInterval(interval);
    };
  }, [logout, authToken, rememberMe]);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== 'conge_auth_token') {
        return;
      }
      if (!event.newValue) {
        setAuthToken(null);
        setUser(null);
        setBalanceDays(0);
        return;
      }
      setAuthToken(event.newValue, true);
      void refreshProfile();
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [refreshProfile]);

  return (
    <AuthContext.Provider
      value={{ user, balanceDays, loading, authError, loginWithSession, refreshProfile, logout }}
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
