import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, setAuthToken } from '../lib/api';
import type { UserProfile } from '../shared/types';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  appMode: string;
  currentPath: string;
  navigate: (path: string) => void;
  login: (email: string, password: string) => Promise<UserProfile>;
  demoLogin: () => Promise<UserProfile>;
  register: (payload: {
    email: string;
    password: string;
    fullName: string;
    country: string;
    accountType: 'personal' | 'business';
    preferredCurrency: string;
  }) => Promise<{ user: UserProfile; demoEmailVerificationToken?: string }>;
  claimAdmin: (payload: {
    email: string;
    fullName: string;
    password: string;
    passcode?: string;
  }) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [appMode, setAppMode] = useState('demo');
  const [currentPath, setCurrentPath] = useState(() => window.location.pathname || '/');

  useEffect(() => {
    const onPopState = () => {
      setCurrentPath(window.location.pathname || '/');
    };
    window.addEventListener('popstate', onPopState);
    apiRequest<{ appMode?: string }>('/api/health')
      .then((res) => {
        if (res.appMode) setAppMode(res.appMode);
      })
      .catch(() => {});
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((path: string) => {
    if (path !== window.location.pathname + window.location.search) {
      window.history.pushState({}, '', path);
    }
    const cleanPath = path.split('?')[0] || '/';
    setCurrentPath(cleanPath);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const refreshUser = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/auth/me');
      setUser(res.user);
    } catch {
      setAuthToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAuthToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const demoLogin = useCallback(async () => {
    const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    setAuthToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(
    async (payload: {
      email: string;
      password: string;
      fullName: string;
      country: string;
      accountType: 'personal' | 'business';
      preferredCurrency: string;
    }) => {
      const res = await apiRequest<{
        token: string;
        user: UserProfile;
        demoEmailVerificationToken?: string;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAuthToken(res.token);
      setUser(res.user);
      return { user: res.user, demoEmailVerificationToken: res.demoEmailVerificationToken };
    },
    []
  );

  const claimAdmin = useCallback(
    async (payload: { email: string; fullName: string; password: string; passcode?: string }) => {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAuthToken(res.token);
      setUser(res.user);
      return res.user;
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on sign-out
    }
    setAuthToken(null);
    setUser(null);
    navigate('/');
  }, [navigate]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        appMode,
        currentPath,
        navigate,
        login,
        demoLogin,
        register,
        claimAdmin,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
