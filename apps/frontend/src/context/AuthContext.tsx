import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { ReactNode } from 'react';
import api from '../lib/api';

export type OrgRole = 'ADMIN' | 'FACILITY_MANAGER' | 'TECHNICIAN' | 'VIEWER';

export interface AuthUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  globalRole: 'SUPER_ADMIN' | 'USER';
  organizationId: string;
  organizationName: string;
  orgRole: OrgRole;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (token: string) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem('token');
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const response = await api.get('/users/me');
      const data = response.data;
      const activeMembership = data.organizationMembers?.find(
        (m: any) => m.organizationId === data.activeOrganizationId
      );

      setUser({
        id: data.id,
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        globalRole: data.globalRole,
        organizationId: data.activeOrganizationId,
        organizationName: activeMembership?.organization?.name || 'Organization',
        orgRole: data.activeOrgRole,
      });
    } catch {
      localStorage.removeItem('token');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = useCallback(
    async (token: string) => {
      localStorage.setItem('token', token);
      setLoading(true);
      await refreshUser();
    },
    [refreshUser]
  );

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}