// ============================================================
// api.ts  –  Central HTTP client to talk to the Express backend
// Replace VITE_API_URL in your .env with e.g. http://localhost:3000
// ============================================================

const BASE_URL = (import.meta.env.VITE_API_URL as string) || 'http://localhost:3000';

// ── Token helpers ────────────────────────────────────────────
const TOKEN_KEY = 'auth_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function removeToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

// ── Core fetch wrapper ───────────────────────────────────────
export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

async function request<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  const token = getToken();
  const requestId = Math.random().toString(36).substring(7);
  const startTime = Date.now();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  // Log outgoing request
  console.log(`[API Request] [${requestId}] ${options.method || 'GET'} ${path}`, {
    body: options.body ? JSON.parse(options.body as string) : undefined,
    headers
  });

  try {
    const res = await fetch(`${BASE_URL}/api${path}`, {
      ...options,
      headers,
    });

    const duration = Date.now() - startTime;
    const json = await res.json().catch(() => ({ success: false, message: 'Invalid JSON response' }));

    // Log incoming response
    console.log(`[API Response] [${requestId}] ${options.method || 'GET'} ${path} ${res.status} (${duration}ms)`, {
      success: json.success,
      data: json.data,
      message: json.message,
      error: json.error
    });

    if (!res.ok && !json.success) {
      const err = new Error(json.message || `HTTP ${res.status}`);
      (err as any).status = res.status;
      throw err;
    }

    return json as ApiResponse<T>;
  } catch (error: any) {
    // Don't spam console for expected 404s (e.g. customer not found while typing)
    if (error?.status !== 404) {
      console.error(`[API Error] [${requestId}] ${options.method || 'GET'} ${path}:`, error);
    }
    throw error;
  }
}

export const api = {
  get: <T = any>(path: string, params?: Record<string, any>) => {
    let url = path;
    if (params) {
      const query = Object.entries(params)
        .filter(([_, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
        .join('&');
      if (query) url += `?${query}`;
    }
    return request<T>(url, { method: 'GET' });
  },
  post: <T = any>(path: string, body: unknown) =>
    request<T>(path, { method: 'POST', body: JSON.stringify(body) }),
  put: <T = any>(path: string, body: unknown) =>
    request<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
  patch: <T = any>(path: string, body: unknown) =>
    request<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: <T = any>(path: string) => request<T>(path, { method: 'DELETE' }),
};

// ============================================================
// Typed API helpers (mirroring backend routes)
// ============================================================

// ── Auth ─────────────────────────────────────────────────────
export const authApi = {
  login: (mobile: string, password: string) =>
    api.post<{ token: string; user: User }>('/auth/login', { mobile, password }),
  me: () => api.get<User>('/auth/me'),
  logout: () => api.post('/auth/logout', {}),
  changePassword: (currentPassword: string, newPassword: string) =>
    api.post('/auth/change-password', { currentPassword, newPassword }),
};

// ── Dashboard ─────────────────────────────────────────────────
export const dashboardApi = {
  getStats: () => api.get('/dashboard'),
};

// ── Users ─────────────────────────────────────────────────────
export const usersApi = {
  findAll: () => api.get('/users'),
  findById: (id: string) => api.get(`/users/${id}`),
  create: (data: unknown) => api.post('/users', data),
  update: (id: string, data: unknown) => api.put(`/users/${id}`, data),
  deactivate: (id: string) => api.put(`/users/${id}/deactivate`, {}),
};

// ── Roles ─────────────────────────────────────────────────────
export const rolesApi = {
  findAll: () => api.get('/roles'),
  create: (data: unknown) => api.post('/roles', data),
  update: (id: string, data: unknown) => api.put(`/roles/${id}`, data),
  delete: (id: string) => api.delete(`/roles/${id}`),
};

// ── Masters ───────────────────────────────────────────────────
export const mastersApi = {
  getProductGroups: () => api.get('/masters/product-groups'),
  createProductGroup: (data: unknown) => api.post('/masters/product-groups', data),
  updateProductGroup: (id: string, data: unknown) => api.put(`/masters/product-groups/${id}`, data),

  getSizes: () => api.get('/masters/sizes'),
  createSize: (data: unknown) => api.post('/masters/sizes', data),
  updateSize: (id: string, data: unknown) => api.put(`/masters/sizes/${id}`, data),

  getColors: () => api.get('/masters/colors'),
  createColor: (data: unknown) => api.post('/masters/colors', data),
  updateColor: (id: string, data: unknown) => api.put(`/masters/colors/${id}`, data),

  getVendors: (params?: any) => api.get('/masters/vendors', params),
  getVendorById: (id: string) => api.get(`/masters/vendors/${id}`),
  createVendor: (data: unknown) => api.post('/masters/vendors', data),
  updateVendor: (id: string, data: unknown) => api.put(`/masters/vendors/${id}`, data),

  getFloors: () => api.get('/masters/floors'),
  createFloor: (data: unknown) => api.post('/masters/floors', data),
  updateFloor: (id: string, data: unknown) => api.put(`/masters/floors/${id}`, data),

  getCities: () => api.get('/masters/cities'),
  createCity: (data: unknown) => api.post('/masters/cities', data),
  updateCity: (id: string, data: unknown) => api.put(`/masters/cities/${id}`, data),

  getProductMasters: () => api.get('/masters/product-masters'),
  createProductMaster: (data: unknown) => api.post('/masters/product-masters', data),
  updateProductMaster: (id: string, data: unknown) => api.put(`/masters/product-masters/${id}`, data),
  
  getSalesmen: () => api.get('/masters/salesmen'),
  createSalesman: (data: unknown) => api.post('/masters/salesmen', data),
  updateSalesman: (id: string, data: unknown) => api.put(`/masters/salesmen/${id}`, data),
};

// ── Inventory ─────────────────────────────────────────────────
export const inventoryApi = {
  findAll: (params?: any) => api.get('/inventory', params),
  search: (params?: any) => api.get('/inventory/search', params),
  findById: (id: string) => api.get(`/inventory/${id}`),
  create: (data: unknown) => api.post('/inventory', data),
  update: (id: string, data: unknown) => api.put(`/inventory/${id}`, data),
  adjustQuantity: (id: string, data: unknown) => api.put(`/inventory/${id}/adjust-quantity`, data),
  moveToFloor: (id: string, data: unknown) => api.put(`/inventory/${id}/floor`, data),
};

// ── Sales ─────────────────────────────────────────────────────
export const salesApi = {
  getInvoices: (params?: any) => api.get('/sales/invoices', params),
  getInvoiceById: (id: string) => api.get(`/sales/invoices/${id}`),
  createInvoice: (data: unknown) => api.post('/sales/invoices', data),
  updateInvoice: (id: string, data: unknown) => api.put(`/sales/invoices/${id}`, data),
};

// ── Sales Orders ──────────────────────────────────────────────
export const salesOrdersApi = {
  findAll: (params?: any) => api.get('/sales-orders', params),
  findById: (id: string) => api.get(`/sales-orders/${id}`),
  create: (data: unknown) => api.post('/sales-orders', data),
  update: (id: string, data: unknown) => api.put(`/sales-orders/${id}`, data),
  cancel: (id: string) => api.put(`/sales-orders/${id}/cancel`, {}),
  convertToBill: (id: string) => api.post(`/sales-orders/${id}/convert`, {}),
  addAdvance: (id: string, data: any) => api.post(`/sales-orders/${id}/advances`, data),
  adjustAdvance: (id: string, data: any) => api.post(`/sales-orders/advances/${id}/adjust`, data),
};

// ── Sales Returns ─────────────────────────────────────────────
export const salesReturnsApi = {
  findAll: (params?: any) => api.get('/sales-returns', params),
  findById: (id: string) => api.get(`/sales-returns/${id}`),
  create: (data: unknown) => api.post('/sales-returns', data),
  update: (id: string, data: unknown) => api.put(`/sales-returns/${id}`, data),
};

// ── Purchases ─────────────────────────────────────────────────
export const purchasesApi = {
  getOrders: (params?: any) => api.get('/purchases/orders', params),
  getOrderById: (id: string) => api.get(`/purchases/orders/${id}`),
  createOrder: (data: unknown) => api.post('/purchases/orders', data),
  updateOrder: (id: string, data: unknown) => api.put(`/purchases/orders/${id}`, data),
  getInvoices: (params?: any) => api.get('/purchases/invoices', params),
  createInvoice: (data: unknown) => api.post('/purchases/invoices', data),
  getOrderItems: (params?: any) => api.get('/purchases/order-items', params),
  getBulkItems: (id: string) => api.get(`/purchases/bulk-items/${id}`),
};

// ── Purchase Returns ──────────────────────────────────────────
export const purchaseReturnsApi = {
  findAll: (params?: any) => api.get('/purchase-returns', params),
  getItems: (params?: any) => api.get('/purchase-returns/items', params),
  create: (data: unknown) => api.post('/purchase-returns', data),
};

// ── Customers ─────────────────────────────────────────────────
export const customersApi = {
  findAll: (params?: any) => api.get('/customers', params),
  findByMobile: (mobile: string) => api.get(`/customers/${mobile}`),
  findByCard: (card_no: string) => api.get(`/customers/card/${card_no}`),
  getPurchaseHistory: (mobile: string) => api.get(`/customers/${mobile}/history`),
  getCreditBalance: (mobile: string) => api.get(`/customers/${mobile}/credit-balance`),
  getWallet: (mobile: string) => api.get(`/customers/${mobile}/wallet`),
  create: (data: unknown) => api.post('/customers', data),
  update: (id: string, data: unknown) => api.put(`/customers/${id}`, data),
  processLoyalty: (month?: number, year?: number) =>
    api.post('/customers/process-loyalty', { month, year }),
  backfillCards: () => api.post('/customers/backfill-cards', {}),
};

// ── Bookings ──────────────────────────────────────────────────
export const bookingsApi = {
  findAll: (params?: any) => api.get('/bookings', params),
  findById: (id: string) => api.get(`/bookings/${id}`),
  create: (data: unknown) => api.post('/bookings', data),
  update: (id: string, data: unknown) => api.put(`/bookings/${id}`, data),
  cancel: (id: string) => api.put(`/bookings/${id}/cancel`, {}),
};

// ── Payments ──────────────────────────────────────────────────
export const paymentsApi = {
  findAll: (params?: any) => api.get('/payments', params),
  create: (data: unknown) => api.post('/payments', data),
  delete: (id: string) => api.delete(`/payments/${id}`),
  repairBalances: () => api.post('/payments/repair-balances', {}),
};

// ── Reports ───────────────────────────────────────────────────
export const reportsApi = {
  sales: (params?: any) => api.get('/reports/sales', params),
  salesAnalysis: (params?: any) => api.get('/reports/sales-analysis', params),
  purchases: (params?: any) => api.get('/reports/purchases', params),
  inventory: (params?: any) => api.get('/reports/inventory', params),
  getInventoryPhoto: (barcode: string) => api.get(`/reports/inventory/photo/${barcode}`),
  gst: (params?: any) => api.get('/reports/gst', params),
  salesman: (params?: any) => api.get('/reports/salesman', params),
  customers: (params?: any) => api.get('/reports/customers', params),
  profitability: (params?: any) => api.get('/reports/profitability', params),
  purchaseAnalysis: (params?: any) => api.get('/reports/purchase-analysis', params),
  vendorProfitability: (params?: any) => api.get('/reports/vendor-profitability', params),
  topSelling: (params?: any) => api.get('/reports/top-selling', params),
  slowMoving: (params?: any) => api.get('/reports/slow-moving', params),
  salesReturns: (params: any) => api.get('/reports/sales-returns', params),
  floorwiseSales: (params?: any) => api.get('/reports/floorwise-sales', params),
  cash: (params?: any) => api.get('/reports/cash', params),
  vendorAnalysis: (params?: any) => api.get('/reports/vendor-analysis', params),
  designAnalysis: (params?: any) => api.get('/reports/design-analysis', params),
  advances: (params?: any) => api.get('/reports/advances', params),
  loyaltyAnalysis: (params?: any) => api.get('/reports/loyalty-analysis', params),
  paymentModeReport: (params?: any) => api.get('/reports/payment-mode-report', params),
  tallyPayloadAudit: (params?: any) => api.get('/reports/tally-payload-audit', params),
  approval: (params?: any) => api.get('/reports/approval', params),
  walletLedger: (params?: any) => api.get('/reports/wallet-ledger', params),
  pendingPayments: () => api.get('/reports/pending-payments'),
  customerCredits: (params?: any) => api.get('/reports/customer-credits', params),
  customerLedger: (customerId: string) => api.get(`/reports/customer-ledger/${customerId}`),
  barcodeReconciliation: (params?: any) => api.get('/reports/barcode-reconciliation', params),
  stockLedger: (params?: any) => api.get('/reports/stock-ledger', params),
};

// ── Discounts ─────────────────────────────────────────────────
export const discountsApi = {
  findAll: () => api.get('/discounts'),
  create: (data: unknown) => api.post('/discounts', data),
  update: (id: string, data: unknown) => api.put(`/discounts/${id}`, data),
  delete: (id: string) => api.delete(`/discounts/${id}`),
};

// ── Commission ────────────────────────────────────────────────
export const commissionApi = {
  getSlabs: () => api.get('/commission/slabs'),
  createSlab: (data: unknown) => api.post('/commission/slabs', data),
  updateSlab: (id: string, data: unknown) => api.put(`/commission/slabs/${id}`, data),
  deleteSlab: (id: string) => api.delete(`/commission/slabs/${id}`),
  getPayoutCodes: () => api.get('/commission/payout-codes'),
  createPayoutCode: (data: unknown) => api.post('/commission/payout-codes', data),
  updatePayoutCode: (id: string, data: unknown) => api.put(`/commission/payout-codes/${id}`, data),
  deletePayoutCode: (id: string) => api.delete(`/commission/payout-codes/${id}`),
};

// ── Tally ─────────────────────────────────────────────────────
export const creditCouponsApi = {
  validate: (coupon_no: string) => api.get(`/credit-coupons/validate/${coupon_no}`),
  redeem: (coupon_no: string, invoice_id: string) => api.post('/credit-coupons/redeem', { coupon_no, invoice_id }),
  getByCustomer: (mobile: string) => api.get<any[]>(`/credit-coupons/customer/${mobile}`),
  getDetails: (coupon_no: string) => api.get(`/credit-coupons/${coupon_no}`),
  list: (filters: any) => api.get('/credit-coupons', filters),
  adjust: (coupon_no: string, data: any) => api.post(`/credit-coupons/adjust/${coupon_no}`, data),
};

export const tallyApi = {
  getUnsyncedSales: () => api.get('/tally/unsynced-sales'),
  markSynced: (data: unknown) => api.post('/tally/mark-synced', data),
  updateStatus: (id: string, status: string) => api.put(`/tally/${id}/status`, { status }),
};

// ── Defective Stock ───────────────────────────────────────────
export const defectiveStockApi = {
  findAll: (params?: any) => api.get('/defective-stock', params),
  create: (data: unknown) => api.post('/defective-stock', data),
  delete: (id: string) => api.delete(`/defective-stock/${id}`),
};

// ── Vouchers ──────────────────────────────────────────────────
export const vouchersApi = {
  findAll: (params?: any) => api.get('/vouchers', params),
  validate: (code: string) => api.get(`/vouchers/validate/${code}`),
  getDetails: (code: string) => api.get(`/vouchers/${code}`),
  generate: (data: { 
    discount_master_id: string; 
    prefix: string; 
    start_no: number; 
    end_no: number; 
    expiry_date?: string 
  }) => api.post('/vouchers/generate', data),
};

// ── Health ────────────────────────────────────────────────────
export const healthApi = {
  check: () => api.get('/health'),
};

// ── RPC ───────────────────────────────────────────────────────
export const rpcApi = {
  call: (functionName: string, args: any = {}) => api.post(`/rpc/${functionName}`, args),
};

// ── Shared User type ──────────────────────────────────────────
export type UserRole = 'Admin' | 'Sub-Admin' | 'Owner' | 'Team_Leader' | 'Executor' | 'Vendor';

export interface User {
  id: string;
  email?: string;
  mobile?: string;
  name?: string;
  role: UserRole;
  role_id?: string;
  mapped_floor?: string;
  mapped_salesman?: string;
  vendor_id?: string;
  active: boolean;
  permissions?: RolePermissions;
}

export interface RolePermissions {
  can_view_cost: boolean;
  can_view_mrp: boolean;
  can_manage_purchases: boolean;
  can_manage_sales: boolean;
  can_view_reports: boolean;
  can_manage_inventory: boolean;
  can_manage_masters: boolean;
  can_manage_users: boolean;
  can_view_dashboard: boolean;
}
