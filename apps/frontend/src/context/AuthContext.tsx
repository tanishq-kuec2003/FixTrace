import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { ReactNode } from 'react';
import axios from 'axios';
import api from '../lib/api';

export type OrgRole =
  | 'ADMIN'
  | 'FACILITY_MANAGER'
  | 'TECHNICIAN'
  | 'VIEWER'
  | 'TENANT';

export interface UserStats {
  assignedActiveCount: number;
  completedByMeCount: number;
  reportedByMeCount: number;
}

export interface AuthUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  phoneVerifiedAt: string | null;
  globalRole: 'SUPER_ADMIN' | 'USER';
  organizationId: string;
  organizationName: string;
  orgRole: OrgRole;
  stats: UserStats;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (token: string) => Promise<AuthUser | null>;
  logout: () => void;
  refreshUser: () => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function getRoleHome(role: OrgRole): string {
  switch (role) {
    case 'TENANT':
      return '/tenant';
    case 'TECHNICIAN':
      return '/worker';
    case 'ADMIN':
    case 'FACILITY_MANAGER':
    case 'VIEWER':
    default:
      return '/dashboard';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    setUser(null);
  }, []);

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    const token = localStorage.getItem('token');
    if (!token) {
      setUser(null);
      setLoading(false);
      return null;
    }

    try {
      const response = await api.get('/users/me');
      const data = response.data;
      const activeMembership = data.organizationMembers?.find(
        (m: { organizationId: string; organization?: { name?: string } }) =>
          m.organizationId === data.activeOrganizationId
      );

      const authUser: AuthUser = {
        id: data.id,
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email ?? null,
        phone: data.phone ?? null,
        phoneVerifiedAt: data.phoneVerifiedAt ?? null,
        globalRole: data.globalRole,
        organizationId: data.activeOrganizationId,
        organizationName: activeMembership?.organization?.name || 'Organization',
        orgRole: data.activeOrgRole,
        stats: data.stats || {
          assignedActiveCount: 0,
          completedByMeCount: 0,
          reportedByMeCount: 0,
        },
      };

      setUser(authUser);
      return authUser;
    } catch (err: unknown) {
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      if (status === 401 || status === 403) {
        localStorage.removeItem('token');
        setUser(null);
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = useCallback(
    async (token: string): Promise<AuthUser | null> => {
      localStorage.setItem('token', token);
      setLoading(true);
      return refreshUser();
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