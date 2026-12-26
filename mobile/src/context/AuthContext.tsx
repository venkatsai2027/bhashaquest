import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiClient, setSessionInvalidatedHandler } from '../services/apiClient';
import {
  clearTokens,
  getAccessToken,
  getCachedUser,
  getRefreshToken,
  saveCachedUser,
  saveTokens,
} from '../services/secureStorage';
import { UserProfile } from '../types';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    email: string;
    username: string;
    displayName: string;
    password: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshProfile = async () => {
    try {
      const { data } = await apiClient.get<UserProfile>('/progress/me');
      setUser(data);
      await saveCachedUser(data);
    } catch (err: any) {
      // Stay logged in on network hiccups, timeouts, 429, or Render cold starts.
      // Only clear user if apiClient confirmed the session is truly invalid (401).
      const status = err?.response?.status;
      if (status === 401) {
        const stillHasToken = await getAccessToken();
        if (!stillHasToken) {
          setUser(null);
        }
      }
    }
  };

  useEffect(() => {
    setSessionInvalidatedHandler(() => {
      setUser(null);
    });
    return () => setSessionInvalidatedHandler(null);
  }, []);

  useEffect(() => {
    (async () => {
      const token = await getAccessToken();
      if (token) {
        const cached = await getCachedUser();
        if (cached) {
          setUser(cached);
          setLoading(false);
          // Silently sync latest stats in background without kicking user out
          void refreshProfile();
          return;
        }
        await refreshProfile();
      }
      setLoading(false);
    })();
  }, []);

  const login = async (email: string, password: string) => {
    const { data } = await apiClient.post('/auth/login', {
      email: email.trim().toLowerCase(),
      password,
    });
    await saveTokens(data.accessToken, data.refreshToken);
    setUser(data.user);
    await saveCachedUser(data.user);
    void refreshProfile();
  };

  const register = async (payload: {
    email: string;
    username: string;
    displayName: string;
    password: string;
  }) => {
    const { data } = await apiClient.post('/auth/register', {
      ...payload,
      email: payload.email.trim().toLowerCase(),
      username: payload.username.trim(),
      displayName: payload.displayName.trim(),
    });
    await saveTokens(data.accessToken, data.refreshToken);
    setUser(data.user);
    await saveCachedUser(data.user);
    void refreshProfile();
  };

  const logout = async () => {
    try {
      const refreshToken = await getRefreshToken();
      if (refreshToken) {
        await apiClient.post('/auth/logout', { refreshToken });
      }
    } catch {
      // Ignore network errors during logout
    } finally {
      await clearTokens();
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
