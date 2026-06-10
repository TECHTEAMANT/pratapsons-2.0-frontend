import React, { createContext, useContext, useEffect, useState } from 'react';
import { authApi, getToken, setToken, removeToken, User, RolePermissions } from '../lib/api';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signIn: (mobile: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** Build permissions from a user object (handles both flat and nested roleRelation) */
function buildPermissions(userData: any): RolePermissions | undefined {
  // If backend already returns flat permissions (from login OR the fixed /me endpoint)
  if (userData?.permissions) return userData.permissions;

  // If backend returns roleRelation or roles (TypeORM relation — different naming)
  const role = userData?.roleRelation ?? userData?.roles;
  const isAdmin = userData?.role === 'Admin';
  if (role || isAdmin) {
    return {
      can_view_cost: isAdmin || role?.can_view_cost || false,
      can_view_mrp: isAdmin || role?.can_view_mrp || false,
      can_manage_purchases: isAdmin || role?.can_manage_purchases || false,
      can_manage_sales: isAdmin || role?.can_manage_sales || false,
      can_view_reports: isAdmin || role?.can_view_reports || false,
      can_manage_inventory: isAdmin || role?.can_manage_inventory || false,
      can_manage_masters: isAdmin || role?.can_manage_masters || false,
      can_manage_users: isAdmin || role?.can_manage_users || false,
      can_view_dashboard: isAdmin || (role?.can_view_dashboard ?? true),
    };
  }
  return undefined;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // On mount: restore session from stored JWT
  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    // Verify token by fetching current user profile
    authApi.me()
      .then(res => {
        if (res.success && res.data) {
          const userData = res.data as any;
          setUser({
            ...userData,
            permissions: buildPermissions(userData),
          });
        } else {
          removeToken();
        }
      })
      .catch(() => {
        removeToken();
      })
      .finally(() => setLoading(false));
  }, []);

  const signIn = async (mobile: string, password: string): Promise<{ error: Error | null }> => {
    try {
      const res = await authApi.login(mobile, password);
      if (res.success && res.data) {
        setToken(res.data.token);
        const userData = res.data.user as any;
        setUser({
          ...userData,
          permissions: buildPermissions(userData),
        });
        return { error: null };
      }
      throw new Error(res.message || 'Login failed');
    } catch (err: any) {
      return { error: err as Error };
    }
  };

  const signOut = async () => {
    try {
      await authApi.logout();
    } catch {
      // ignore logout errors
    } finally {
      removeToken();
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
