import { useState, useEffect } from 'react';
import { RolePermissions } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';

const defaultPermissions: RolePermissions = {
  can_view_cost: false,
  can_view_mrp: false,
  can_manage_purchases: false,
  can_manage_sales: false,
  can_view_reports: false,
  can_manage_inventory: false,
  can_manage_masters: false,
  can_manage_users: false,
  can_view_dashboard: false,
};

const adminPermissions: RolePermissions = {
  can_view_cost: true,
  can_view_mrp: true,
  can_manage_purchases: true,
  can_manage_sales: true,
  can_view_reports: true,
  can_manage_inventory: true,
  can_manage_masters: true,
  can_manage_users: true,
  can_view_dashboard: true,
};

export function usePermissions() {
  const { user } = useAuth();
  const [permissions, setPermissions] = useState<RolePermissions>(defaultPermissions);
  const [loading, setLoading] = useState(true);
  const [roleName, setRoleName] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setPermissions(defaultPermissions);
      setRoleName(null);
      setLoading(false);
      return;
    }

    // Permissions are embedded in the user object from the login/me response
    if (user.permissions) {
      setPermissions(user.permissions);
      // Prefer the human-readable role_name (e.g. "Sub-Admin") over the raw role field
      setRoleName((user as any).role_name || user.role || null);
    } else if (user.role === 'Admin') {
      // Admin users get all permissions by default
      setPermissions(adminPermissions);
      setRoleName((user as any).role_name || 'Admin');
    } else {
      setPermissions(defaultPermissions);
      setRoleName((user as any).role_name || user.role || null);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    const handler = () => {
      // Permissions change events — re-derive from user
      if (user?.permissions) {
        setPermissions(user.permissions);
      } else if (user?.role === 'Admin') {
        setPermissions(adminPermissions);
      }
    };
    window.addEventListener('roles-changed', handler);
    return () => window.removeEventListener('roles-changed', handler);
  }, [user]);

  return { permissions, loading, roleName };
}
