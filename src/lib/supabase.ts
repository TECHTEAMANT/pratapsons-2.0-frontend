/**
 * supabase.ts - COMPATIBILITY SHIM
 * ============================================================
 * This file replaces the old Supabase client with a thin proxy
 * that routes all calls to the Express backend API.
 * 
 * The shape of each call mirrors Supabase's fluent query builder
 * so that existing components continue to compile without changes.
 * ============================================================
 */

import { getToken, setToken, removeToken, UserRole, User as ApiUser } from './api';

const BASE_URL = (import.meta.env.VITE_API_URL as string) || 'http://localhost:3000';

// ─── Convenience HTTP helpers ─────────────────────────────────────────────────
async function apiFetch(path: string, options: RequestInit = {}): Promise<any> {
  const token = getToken();
  const requestId = Math.random().toString(36).substring(7);
  const startTime = Date.now();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  // Log outgoing request
  console.log(`[Supabase Shim Request] [${requestId}] ${options.method || 'GET'} ${path}`, {
    body: options.body ? JSON.parse(options.body as string) : undefined,
    headers
  });

  try {
    const res = await fetch(`${BASE_URL}/api${path}`, { ...options, headers });
    const duration = Date.now() - startTime;
    const json = await res.json().catch(() => ({}));

    // Log incoming response
    console.log(`[Supabase Shim Response] [${requestId}] ${options.method || 'GET'} ${path} ${res.status} (${duration}ms)`, {
      json
    });

    return { ok: res.ok, status: res.status, json };
  } catch (error: any) {
    console.error(`[Supabase Shim Error] [${requestId}] ${options.method || 'GET'} ${path}:`, error);
    throw error;
  }
}

// ─── Map Supabase table names → backend API paths ────────────────────────────
const TABLE_MAP: Record<string, string> = {
  'users': '/users',
  'roles': '/roles',
  'product_items': '/inventory',
  'barcode_batches': '/inventory',
  'product_groups': '/masters/product-groups',
  'sizes': '/masters/sizes',
  'colors': '/masters/colors',
  'vendors': '/masters/vendors',
  'floors': '/masters/floors',
  'cities': '/masters/cities',
  'product_masters': '/masters/product-masters',
  'customers': '/customers',
  'sales_invoices': '/sales/invoices',
  'sales_orders': '/sales-orders',
  'sales_returns': '/sales-returns',
  'sales_return_items': '/sales-returns/items',
  'purchase_orders': '/purchases/orders',
  'purchase_invoices': '/purchases/invoices',
  'purchase_returns': '/purchase-returns',
  'bookings': '/bookings',
  'payments': '/payments',
  'payment_receipts': '/payments',
  'discount_masters': '/discounts',
  'discount_master': '/discounts',
  'commission_slabs': '/commission/slabs',
  'payout_codes': '/commission/payout-codes',
  'tally_sync': '/tally/unsynced-sales',
  'loyalty_config': '/customers',
  'dashboard': '/dashboard',
  'purchase_order_items': '/purchases/order-items',
  'sales_order_items': '/sales-orders/items',
  'sales_invoice_items': '/sales/invoice-items',
  'sales_order_advances': '/sales-orders/advances',
  'barcode_batches_search': '/inventory/search',
  'defective_stock': '/defective-stock',
  'purchase_items': '/purchases/purchase-items',
  'purchase_return_items': '/purchase-returns/items',
  'barcode_print_logs': '/masters/barcode-print-logs',
};

function getApiPath(table: string): string {
  return TABLE_MAP[table] || `/${table.replace(/_/g, '-')}`;
}

// ─── Fluent query builder ─────────────────────────────────────────────────────
function createQueryBuilder(table: string) {
  const apiPath = getApiPath(table);
  const params: Record<string, string> = {};
  let _method = 'GET';
  let _body: any = undefined;
  let _id: string | undefined = undefined;
  let _subPath = '';

  const stringifyVal = (v: any) => (typeof v === 'object' && v !== null) ? (v.id || v.value || JSON.stringify(v)) : String(v);

  const builder: any = {
    _table: table,
    _resolve: async () => {
      try {
        let path = apiPath + (_id ? `/${_id}` : '') + _subPath;
        // Append query parameters for GET, DELETE, and PUT if they exist
        if (Object.keys(params).length > 0) {
          const separator = path.includes('?') ? '&' : '?';
          path += separator + new URLSearchParams(params).toString();
        }
        const result = await apiFetch(path, {
          method: _method,
          body: _body ? JSON.stringify(_body) : undefined,
        });
        if (!result.ok) {
          return { data: null, error: { message: result.json?.message || `HTTP ${result.status}` }, count: null };
        }
        
        let data = result.json?.data ?? result.json;
        const pagination = result.json?.pagination ?? result.json?.data?.pagination ?? null;
        
        // Handle paginated responses from backend: { data: [...], total, page, limit }
        if (data && typeof data === 'object' && !Array.isArray(data) && Array.isArray(data.data)) {
          data = data.data;
        }

        const count = pagination?.total ?? (Array.isArray(data) ? data.length : 0);
        return { data, error: null, count, pagination };
      } catch (err: any) {
        return { data: null, error: { message: err.message }, count: null, pagination: null };
      }
    },
  };

  // Chain methods
  builder.select = (_cols?: string, opts?: any) => {
    if (_method !== 'POST' && _method !== 'PUT' && _method !== 'DELETE') {
      _method = 'GET';
    }
    if (opts?.count === 'exact' && opts?.head) {
      // Just need the count
    }
    return builder;
  };
  builder.insert = (rows: any | any[]) => {
    _method = 'POST';
    const bulkTables = [
      'tally_sync', 
      'payment_receipt_items', 
      'purchase_order_items', 
      'sales_order_items', 
      'purchase_items', 
      'sales_invoice_items'
    ];
    if (bulkTables.includes(table)) {
      _body = rows;
    } else {
      _body = Array.isArray(rows) ? rows[0] : rows;
    }
    return builder;
  };
  builder.update = (data: any) => {
    _method = 'PUT';
    _body = data;
    return builder;
  };
  builder.delete = () => {
    _method = 'DELETE';
    return builder;
  };
  builder.upsert = (data: any) => {
    _method = 'POST';
    _body = data;
    return builder;
  };
  builder.eq = (col: string, val: any) => {
    if (col === 'id') {
      _id = stringifyVal(val);
    } else {
      params[col] = stringifyVal(val);
    }
    return builder;
  };
  builder.is = (col: string, val: any) => {
    params[`is_${col}`] = val === null ? 'null' : String(val);
    return builder;
  };
  builder.neq = (col: string, val: any) => { params[`neq_${col}`] = stringifyVal(val); return builder; };
  builder.gt = (col: string, val: any) => { params[`gt_${col}`] = stringifyVal(val); return builder; };
  builder.gte = (col: string, val: any) => { params[`gte_${col}`] = stringifyVal(val); return builder; };
  builder.lt = (col: string, val: any) => { params[`lt_${col}`] = stringifyVal(val); return builder; };
  builder.lte = (col: string, val: any) => { params[`lte_${col}`] = stringifyVal(val); return builder; };
  builder.filter = (col: string, op: string, val: any) => {
    const operatorMap: Record<string, string> = {
      'eq': '',
      'neq': 'neq_',
      'gt': 'gt_',
      'gte': 'gte_',
      'lt': 'lt_',
      'lte': 'lte_',
      'ilike': 'search_',
      'like': 'search_',
      'in': '',
    };
    const prefix = operatorMap[op] ?? `${op}_`;
    params[`${prefix}${col}`] = stringifyVal(val);
    return builder;
  };
  builder.ilike = (col: string, val: any) => { params[`search_${col}`] = stringifyVal(val).replace(/%/g, ''); return builder; };
  builder.like = (col: string, val: any) => { params[`search_${col}`] = stringifyVal(val).replace(/%/g, ''); return builder; };
  builder.or = (filter: string) => {
    // Handle both .ilike. (fuzzy) and .eq. (exact) OR filters
    if (filter.includes('.ilike.') || filter.includes('.eq.')) {
      // Extract the value (usually the last part after the last dot or after %...%)
      const parts = filter.split('.');
      const val = parts[parts.length - 1].replace(/%/g, '');
      if (val) {
        params['search'] = val;
      }
    }
    return builder;
  };
  builder.in = (col: string, vals: any[]) => { params[col] = vals.map(stringifyVal).join(','); return builder; };
  builder.order = (col: string, opts?: any) => { 
    params['sort'] = col; 
    params['order'] = opts?.ascending === false ? 'DESC' : 'ASC'; 
    return builder; 
  };
  builder.limit = (n: number) => { params['limit'] = String(n); return builder; };
  builder.range = (from: number, to: number) => { 
    params['offset'] = String(from); 
    params['limit'] = String(to - from + 1); 
    return builder; 
  };
  builder.single = () => {
    // Return the first result
    const orig = builder._resolve;
    builder._resolve = async () => {
      const res = await orig();
      if (Array.isArray(res.data)) {
        return { ...res, data: res.data[0] ?? null };
      }
      return res;
    };
    return builder;
  };
  builder.maybeSingle = () => builder.single();
  builder.returns = () => builder;
  builder.throwOnError = () => builder;

  // Make the builder thenable (await-able)
  builder.then = (resolve: any, reject: any) => {
    return builder._resolve().then(resolve, reject);
  };

  return builder;
}

// ─── Auth shim ────────────────────────────────────────────────────────────────
const authShim = {
  getSession: async () => {
    const token = getToken();
    if (!token) return { data: { session: null }, error: null };
    try {
      const result = await apiFetch('/auth/me');
      if (!result.ok) {
        removeToken();
        return { data: { session: null }, error: null };
      }
      const user = result.json?.data;
      return {
        data: {
          session: {
            access_token: token,
            user: { id: user?.id, email: user?.email },
          }
        },
        error: null
      };
    } catch {
      return { data: { session: null }, error: null };
    }
  },

  onAuthStateChange: (_event: string, _session: any) => {
    // No-op stub — auth state is managed by AuthContext
    return { data: { subscription: { unsubscribe: () => {} } } };
  },

  getUser: async () => {
    try {
      const result = await apiFetch('/auth/me');
      if (!result.ok) throw new Error('Not authenticated');
      return { data: { user: result.json?.data }, error: null };
    } catch (err: any) {
      return { data: { user: null }, error: { message: err.message } };
    }
  },

  signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
    // Extract mobile from email (format: mobile@login.local)
    const mobile = email.replace('@login.local', '');
    try {
      const result = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ mobile, password }),
      });
      if (!result.ok) throw new Error(result.json?.message || 'Login failed');
      const { token } = result.json?.data || {};
      if (token) setToken(token);
      return { data: { user: result.json?.data?.user }, error: null };
    } catch (err: any) {
      return { data: { user: null }, error: { message: err.message } };
    }
  },

  signUp: async ({ email, password }: { email: string; password: string }) => {
    const mobile = email.replace('@login.local', '');
    try {
      const result = await apiFetch('/users', {
        method: 'POST',
        body: JSON.stringify({ mobile, password, email, name: mobile, role_id: null }),
      });
      if (!result.ok) throw new Error(result.json?.message || 'Signup failed');
      return { data: { user: result.json?.data }, error: null };
    } catch (err: any) {
      return { data: { user: null }, error: { message: err.message } };
    }
  },

  signOut: async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } finally {
      removeToken();
    }
    return { error: null };
  },
};

// ─── Storage shim ─────────────────────────────────────────────────────────────
const storageShim = {
  from: (bucket: string) => ({
    upload: async (path: string, file: any) => {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('path', path);
      formData.append('bucket', bucket);
      try {
        const result = await apiFetch('/storage/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'undefined' }, // Let fetch set boundary
          body: formData as any,
        });
        return { data: result.json?.data, error: result.ok ? null : { message: result.json?.message || 'Upload failed' } };
      } catch (err: any) {
        return { data: null, error: { message: err.message } };
      }
    },
    getPublicUrl: (path: string) => {
      return { data: { publicUrl: `${BASE_URL}/api/storage/files/${path}` } };
    }
  })
};

// ─── RPC shim ─────────────────────────────────────────────────────────────────
async function rpcShim(fn: string, args?: any): Promise<any> {
  // Direct mobile login logic
  if (fn === 'get_email_by_mobile') {
    return { data: null, error: null };
  }
  try {
    const result = await apiFetch(`/rpc/${fn}`, {
      method: 'POST',
      body: JSON.stringify(args || {}),
    });
    return { 
      data: result.json?.data ?? result.json, 
      error: result.ok ? null : { message: result.json?.message || `RPC ${fn} failed` } 
    };
  } catch (err: any) {
    return { data: null, error: { message: err.message } };
  }
}

// ─── Main supabase export ─────────────────────────────────────────────────────
export const supabase = {
  from: (table: string) => createQueryBuilder(table),
  auth: authShim,
  rpc: rpcShim,
  storage: storageShim,
};

// ─── Re-export User type for compatibility ────────────────────────────────────
export type { UserRole };
export type { ApiUser as User };
