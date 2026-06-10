import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { tallyApi, mastersApi } from '../lib/api';
import { downloadTallyJSON, generatePurchaseReturnTallyExportData, generateSalesReturnTallyExportData, mapPurchaseToAccountsNTax, mapSalesToAccountsNTax, mapPaymentReceiptToAccountsNTax, mapDailySalesToAccountsNTax, mapDailyReturnsToAccountsNTax, mapInvoiceToReceipt, mapOrderAdvanceToReceipt, mapReturnCouponToReceipt } from '../utils/tally';
import { Download, Check, RefreshCw, FileJson, AlertCircle, Loader, ShoppingCart, Package, Link, LogIn, X, Eye, EyeOff, BarChart2, TrendingUp, TrendingDown, Calendar, Trash2 } from 'lucide-react';

// ─── External API Config ────────────────────────────────────────────────────
// const ANT_BASE = 'https://apis-dev.accountsntax.com/api/v1';
const ANT_BASE = import.meta.env.VITE_ANT_BASE || 'https://apis.accountsntax.com/api/v1';

// TODO: Replace these placeholder paths with real endpoints once confirmed
const ANT_ENDPOINTS: Record<string, string> = {
  purchase:    `${ANT_BASE}/invoices/create-purchase-invoice`,
  sales:       `${ANT_BASE}/invoices/create-sales-invoice`,
  debit_note:  `${ANT_BASE}/invoices/create-debit-note`,
  credit_note: `${ANT_BASE}/invoices/create-credit-note`,
  sales_return: `${ANT_BASE}/invoices/create-credit-note`,
  receipt: `${ANT_BASE}/invoices/create-journal`,
  payment: `${ANT_BASE}/vouchers/payments`, // Tentative endpoint
};

// ─── Voucher type display config ────────────────────────────────────────────
const VOUCHER_TYPES = [
  { key: 'purchase',        label: 'Purchase',        icon: Package,      color: 'blue'   },
  { key: 'sales',           label: 'Sales',           icon: ShoppingCart, color: 'green'  },
  { key: 'receipt',         label: 'Receipt',         icon: Check,        color: 'purple' },
  { key: 'payment',         label: 'Payment',         icon: TrendingDown, color: 'red'    },
  { key: 'debit_note',      label: 'Debit Note',      icon: TrendingDown, color: 'red'    },
  { key: 'credit_note',     label: 'Credit Note',     icon: TrendingUp,   color: 'purple' },
  { key: 'sales_return',    label: 'Sales Return',    icon: TrendingUp,   color: 'purple' },
  { key: 'purchase_return', label: 'Purchase Return', icon: TrendingDown, color: 'red'    },
] as const;

type VoucherKey = typeof VOUCHER_TYPES[number]['key'];

interface VoucherEntry {
  [key: string]: any;
}

interface VoucherAnalysis {
  count: number;
  total: number;
  data: VoucherEntry[];
  error?: string;
  loaded: boolean;
}

type TallyRecordType = 'sales' | 'purchase' | 'purchase_return' | 'sales_return' | 'receipt' | 'payment' | 'payment_receipt';

// ─── Tally Sync Record interface ────────────────────────────────────────────
interface TallySyncRecord {
  id: string;
  record_type: string;
  invoice_id: string | null;
  po_id: string | null;
  receipt_id: string | null;
  purchase_return_id: string | null;
  sales_return_id: string | null;
  invoice_number: string;
  invoice_date: string;
  customer_name: string;
  customer_mobile: string;
  total_amount: number;
  sync_status: string;
  synced_at: string | null;
  error_message: string | null;
  created_at: string;
  sync_data: any;
}

// ─── Helper ─────────────────────────────────────────────────────────────────
const colorMap: Record<string, string> = {
  blue:   'bg-blue-50 text-blue-700 border-blue-200',
  green:  'bg-green-50 text-green-700 border-green-200',
  red:    'bg-red-50 text-red-700 border-red-200',
  purple: 'bg-purple-50 text-purple-700 border-purple-200',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
};
const badgeMap: Record<string, string> = {
  blue:   'bg-blue-100 text-blue-800',
  green:  'bg-green-100 text-green-800',
  red:    'bg-red-100 text-red-800',
  purple: 'bg-purple-100 text-purple-800',
  indigo: 'bg-indigo-100 text-indigo-800',
};

// ─── Login Modal (2-step: email+password → OTP) ───────────────────────────
function LoginModal({
  onClose,
  onSuccess,
}: {
  onClose: () => void;
  onSuccess: (token: string, user: { name: string; email: string; companyId?: string; company_id?: string }) => void;
}) {
  const [step, setStep]         = useState<'credentials' | 'otp'>('credentials');
  const [identity, setIdentity] = useState('');   // email OR mobile number
  const [password, setPassword] = useState('');
  const [otp, setOtp]           = useState('');
  const [otpId, setOtpId]       = useState('');
  const [userId, setUserId]     = useState('');

  const [showPwd, setShowPwd]   = useState(false);
  const [loading, setLoading]   = useState(false);
  const [info, setInfo]         = useState('');
  const [error, setError]       = useState('');

  // Detect whether identity is mobile (digits only) or email
  const isMobile = (val: string) => /^[0-9+]+$/.test(val.trim());

  // Step 1 – send email/mobile + password
  const handleSendOtp = async () => {
    if (!identity.trim() || !password.trim()) {
      setError('Email / Mobile Number and password are required.');
      return;
    }
    setLoading(true);
    setError('');
    setInfo('');
    try {
      // Send `mobile` key for number-only input, `email` for everything else
      const loginPayload = isMobile(identity)
        ? { mobile: identity.trim(), password }
        : { email: identity.trim(), password };

      const res  = await fetch(`${ANT_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(loginPayload),
      });
      const json = await res.json();

      // Case A: OTP flow – msg says "OTP has been sent"
      if (json.data?.otpId) {
        setOtpId(json.data.otpId);
        setUserId(json.data._id || '');
        setInfo(`OTP sent to ${json.data.mobile || identity}. Please enter it below.`);
        setStep('otp');
        return;
      }

      // Case B: Direct token returned (no OTP needed)
      if (json.data?.tokenData?.token) {
        const token = json.data.tokenData.token;
        const user  = json.data?.userData ?? {};
        onSuccess(token, user);
        return;
      }

      throw new Error(json.msg || 'Unexpected response from server');
    } catch (err: any) {
      setError(err.message || 'Login failed. Check credentials and try again.');
    } finally {
      setLoading(false);
    }
  };

  // Step 2 – verify OTP, get JWT token
  const handleVerifyOtp = async () => {
    if (!otp.trim()) {
      setError('Please enter the OTP.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res  = await fetch(`${ANT_BASE}/auth/login/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otpId, otp: otp.trim(), userId }),
      });
      const json = await res.json();

      if (json.data?.tokenData?.token) {
        const token = json.data.tokenData.token;
        const user: any = json.data?.userData ?? {};
        // Normalize companyId from potential company_id field
        if (user.company_id && !user.companyId) {
          user.companyId = user.company_id;
        }
        onSuccess(token, user);
        return;
      }

      throw new Error(json.msg || 'OTP verification failed');
    } catch (err: any) {
      setError(err.message || 'OTP verification failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleBack = () => {
    setStep('credentials');
    setOtp('');
    setOtpId('');
    setError('');
    setInfo('');
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-600 to-blue-600 px-6 py-5 text-white">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-white bg-opacity-20 rounded-xl flex items-center justify-center">
                <Link className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold">Connect AccountsNTax</h3>
                <p className="text-indigo-200 text-xs mt-0.5">
                  {step === 'credentials' ? 'Step 1 of 2 – Enter credentials' : 'Step 2 of 2 – Verify OTP'}
                </p>
              </div>
            </div>
            <button onClick={onClose} className="text-indigo-200 hover:text-white transition">
              <X className="w-5 h-5" />
            </button>
          </div>
          {/* Step indicator */}
          <div className="flex gap-2 mt-4">
            <div className="flex-1 h-1 rounded-full bg-white bg-opacity-80" />
            <div className={`flex-1 h-1 rounded-full transition-all ${step === 'otp' ? 'bg-white bg-opacity-80' : 'bg-white bg-opacity-30'}`} />
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          {/* Info banner */}
          {info && (
            <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 text-blue-700 rounded-lg px-4 py-3 text-sm">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{info}</span>
            </div>
          )}
          {/* Error banner */}
          {error && (
            <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {step === 'credentials' ? (
            <>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Email / Mobile Number</label>
                <input
                  type="text"
                  value={identity}
                  onChange={(e) => setIdentity(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSendOtp()}
                  placeholder="email@example.com or 9876543210"
                  className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
                <div className="relative">
                  <input
                    type={showPwd ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSendOtp()}
                    placeholder="••••••••"
                    className="w-full border border-gray-300 rounded-lg px-4 py-2.5 pr-10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                  />
                  <button type="button" onClick={() => setShowPwd(!showPwd)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button
                onClick={handleSendOtp}
                disabled={loading}
                className="w-full bg-gradient-to-r from-indigo-600 to-blue-600 text-white rounded-lg py-2.5 font-semibold hover:from-indigo-700 hover:to-blue-700 disabled:opacity-50 flex items-center justify-center gap-2 transition"
              >
                {loading
                  ? <><Loader className="w-4 h-4 animate-spin" /> Sending OTP...</>
                  : <><LogIn className="w-4 h-4" /> Continue</>}
              </button>
            </>
          ) : (
            <>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Enter OTP</label>
                <input
                  type="text"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  onKeyDown={(e) => e.key === 'Enter' && handleVerifyOtp()}
                  placeholder="6-digit OTP"
                  maxLength={6}
                  className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm text-center tracking-widest text-lg font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                  autoFocus
                />
              </div>
              <button
                onClick={handleVerifyOtp}
                disabled={loading || otp.length < 4}
                className="w-full bg-gradient-to-r from-indigo-600 to-blue-600 text-white rounded-lg py-2.5 font-semibold hover:from-indigo-700 hover:to-blue-700 disabled:opacity-50 flex items-center justify-center gap-2 transition"
              >
                {loading
                  ? <><Loader className="w-4 h-4 animate-spin" /> Verifying...</>
                  : <><Check className="w-4 h-4" /> Verify &amp; Connect</>}
              </button>
              <button
                onClick={handleSendOtp}
                disabled={loading}
                className="w-full text-indigo-600 text-sm font-medium hover:underline disabled:opacity-50"
              >
                Resend OTP
              </button>
              <button onClick={handleBack} className="w-full text-gray-400 text-xs hover:text-gray-600">
                ← Back to credentials
              </button>
            </>
          )}

          <p className="text-center text-xs text-gray-400">
            Credentials are only used to authenticate with AccountsNTax and are never stored.
          </p>
        </div>
      </div>
    </div>
  );
}

function AnalysisPanel({
  token,
  user,
  onDisconnect,
  activeTab,
  receiptDays = [],
  paymentDays = [],
  globalStats = {},
}: {
  token: string;
  user: { name: string; email: string; companyId?: string; company_id?: string };
  onDisconnect: () => void;
  activeTab: TallyRecordType;
  receiptDays?: any[];
  paymentDays?: any[];
  globalStats?: Record<string, { count: number; total: number }>;
}) {
  const [activeVoucher, setActiveVoucher] = useState<VoucherKey>(activeTab as any);
  
  // Sync local activeVoucher when parent activeTab changes
  useEffect(() => {
    if (activeTab && activeTab !== activeVoucher) {
      setActiveVoucher(activeTab as any);
    }
  }, [activeTab]);

  const [detectedCompanyId, setDetectedCompanyId] = useState<string>('');
  const [detectedVoucherId, setDetectedVoucherId] = useState<string>('');
  const [fromDate, setFromDate]           = useState('');
  const [toDate, setToDate]               = useState('');
  const [analyses, setAnalyses]           = useState<Record<VoucherKey, VoucherAnalysis>>({
    purchase:        { count: 0, total: 0, data: [], loaded: false },
    sales:           { count: 0, total: 0, data: [], loaded: false },
    receipt:         { count: 0, total: 0, data: [], loaded: true }, 
    payment:         { count: 0, total: 0, data: [], loaded: true },
    debit_note:      { count: 0, total: 0, data: [], loaded: false },
    credit_note:     { count: 0, total: 0, data: [], loaded: false },
    sales_return:    { count: 0, total: 0, data: [], loaded: false },
    purchase_return: { count: 0, total: 0, data: [], loaded: false },
  });
  const [showDebug, setShowDebug] = useState(false);

  useEffect(() => {
    // Set default date range to last 30 days
    const today = new Date();
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(today.getDate() - 30);
    
    setFromDate(thirtyDaysAgo.toISOString().split('T')[0]);
    setToDate(today.toISOString().split('T')[0]);
  }, []);
  const [loadingKey, setLoadingKey]       = useState<VoucherKey | null>(null);

  const fetchVoucherData = async (key: VoucherKey) => {
    if (key === 'receipt' || key === 'payment') return; // Handled by parent component
    setLoadingKey(key);
    try {
      const companyId = user?.companyId || user?.company_id || import.meta.env.VITE_TALLY_COMPANY_ID || '69a95f9f5f297c00251a0e7f';
      
      const fetchWithParam = async (paramName: string) => {
        let fetchUrl = ANT_ENDPOINTS[key];
        const p = new URLSearchParams();
        if (fromDate) p.set('from', fromDate);
        if (toDate)   p.set('to', toDate);
        p.set(paramName, companyId);
        
        const qs = p.toString();
        fetchUrl += (fetchUrl.includes('?') ? '&' : '?') + qs;
        
        console.log(`[ANT DEBUG] Fetching (${paramName}): ${fetchUrl}`);
        return fetch(fetchUrl, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        });
      };

      let res = await fetchWithParam('companyId');

      if (res.status === 404) {
        console.log(`[ANT DEBUG] 404 with companyId, retrying with company_id...`);
        res = await fetchWithParam('company_id');
      }

      console.log(`[ANT DEBUG] Status: ${res.status}`);
      const text = await res.text();
      console.log(`[ANT DEBUG] Response Body:`, text);

      let json: any = {};
      try {
        json = JSON.parse(text);
      } catch (e) {
        json = { data: [] };
      }

      // Flexible data extraction — adjust field names to match the actual API
      const records: VoucherEntry[] = Array.isArray(json.data)
        ? json.data
        : Array.isArray(json.data?.list)
        ? json.data.list
        : Array.isArray(json.result)
        ? json.result
        : [];

      const total = records.reduce((sum, r) => {
        const amt = Number(r.amount ?? r.total ?? r.totalAmount ?? r.net_amount ?? 0);
        return sum + (isNaN(amt) ? 0 : amt);
      }, 0);

      console.log(`[ANT DEBUG] Fetched ${records.length} records for ${key}`);
      if (records.length > 0) {
        const cId = records[0].companyId || records[0].company || '';
        const vId = records[0].voucherType || '';
        if (cId) setDetectedCompanyId(cId);
        if (vId) setDetectedVoucherId(vId);
        console.log(`[ANT DEBUG] First record sample:`, records[0]);
        console.log(`[ANT DEBUG] Detected Company ID:`, cId);
        console.log(`[ANT DEBUG] Detected Voucher Type ID:`, vId);
      }

      setAnalyses((prev) => ({
        ...prev,
        [key]: { count: records.length, total, data: records, loaded: true },
      }));
    } catch (err: any) {
      setAnalyses((prev) => ({
        ...prev,
        [key]: { ...prev[key], error: err.message, loaded: true },
      }));
    } finally {
      setLoadingKey(null);
    }
  };

  const fetchAll = async () => {
    for (const vt of VOUCHER_TYPES) {
      if (vt.key !== 'receipt' && vt.key !== 'payment') {
        await fetchVoucherData(vt.key);
      }
    }
  };

  const current      = analyses[activeVoucher];
  const voucherConf  = VOUCHER_TYPES.find((v) => v.key === activeVoucher)!;
  const VoucherIcon  = voucherConf.icon;
  const color        = voucherConf.color;

  // Column names: try to derive from first record
  const columns = current.data.length > 0
    ? Object.keys(current.data[0]).filter((k) => !['_id', '__v', 'createdAt', 'updatedAt', 'userId', 'companyId'].includes(k)).slice(0, 7)
    : [];

  return (
    <div className="mt-6 border border-indigo-100 rounded-2xl overflow-hidden shadow-sm">
      {/* Connected banner */}
      <div className="bg-gradient-to-r from-indigo-600 to-blue-600 px-5 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
          <span className="text-white font-medium text-sm">
            Connected as <span className="font-bold">{user.name}</span>
            <span className="text-indigo-200 ml-1 text-xs">({user.email})</span>
          </span>
        </div>
        <button
          onClick={onDisconnect}
          className="text-indigo-200 hover:text-white text-xs flex items-center gap-1 transition"
        >
          <X className="w-3.5 h-3.5" /> Disconnect
        </button>
      </div>

      <div className="bg-white p-5">
        {/* Date range + fetch all */}
        <div className="flex flex-wrap items-end gap-3 mb-5">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" /> From Date
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" /> To Date
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </div>
          <button
            onClick={fetchAll}
            disabled={loadingKey !== null}
            className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2 transition"
          >
            {loadingKey !== null ? (
              <><Loader className="w-4 h-4 animate-spin" /> Fetching all...</>
            ) : (
              <><BarChart2 className="w-4 h-4" /> Fetch All Types</>
            )}
          </button>
        </div>

        {/* Summary cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
          {VOUCHER_TYPES.map(({ key, label, icon: Icon, color: c }) => {
            const a = analyses[key];
            const isReceipt = key === 'receipt';
            const isPayment = key === 'payment';
            
            let displayCount = a.count;
            let displayTotal = a.total;
            let displayLoaded = a.loaded;

            if (isReceipt) {
              const types = ['payment_receipt_sales', 'payment_receipt_pending', 'payment_receipt_advance', 'payment_receipt_return', 'payment_receipt'];
              displayCount = types.reduce((sum, t) => sum + (globalStats[t]?.count || 0), 0);
              displayTotal = types.reduce((sum, t) => sum + (globalStats[t]?.total || 0), 0);
            } else if (isPayment) {
              // This is Daily Return Journal
              displayCount = paymentDays.length;
              displayTotal = paymentDays.reduce((sum, d) => sum + (d.total || 0), 0);
            } else {
              displayCount = globalStats[key]?.count || 0;
              displayTotal = globalStats[key]?.total || 0;
            }

            return (
              <button
                key={key}
                onClick={() => setActiveVoucher(key)}
                className={`rounded-xl border p-3 text-left transition ${
                  activeVoucher === key
                    ? `${colorMap[c]} border-current shadow-sm`
                    : 'bg-gray-50 border-gray-200 hover:border-gray-300 hover:bg-gray-100'
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <Icon className="w-4 h-4" />
                  <span className="text-xs font-semibold uppercase tracking-wide">{label}</span>
                </div>
                {displayLoaded ? (
                  <>
                    <div className="text-xl font-bold">{displayCount.toLocaleString()}</div>
                    <div className="text-xs opacity-75">₹{displayTotal.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</div>
                  </>
                ) : (
                  <div className="text-xs text-gray-400 italic">Not fetched</div>
                )}
              </button>
            );
          })}
        </div>

        {/* Active voucher panel */}
        <div className={`rounded-xl border ${colorMap[color]} p-4`}>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <VoucherIcon className="w-5 h-5" />
              <h4 className="font-semibold text-base">{voucherConf.label} Vouchers</h4>
              {(activeVoucher === 'receipt' || activeVoucher === 'payment') && (
                <span className={`ml-2 px-2 py-0.5 rounded-full text-xs font-semibold ${badgeMap[color]}`}>
                  {activeVoucher === 'receipt' ? receiptDays.length : paymentDays.length} days
                </span>
              )}
            </div>
            {activeVoucher !== 'receipt' && activeVoucher !== 'payment' && (
              <button
                onClick={() => fetchVoucherData(activeVoucher)}
                disabled={loadingKey !== null}
                className="px-3 py-1.5 bg-white border border-current rounded-lg text-xs font-semibold flex items-center gap-1.5 hover:shadow-sm disabled:opacity-50 transition"
              >
                {loadingKey === activeVoucher ? (
                  <><Loader className="w-3.5 h-3.5 animate-spin" /> Loading...</>
                ) : (
                  <><RefreshCw className="w-3.5 h-3.5" /> Fetch {voucherConf.label}</>
                )}
              </button>
            )}
          </div>

          {/* Error */}
          {current.error && (
            <div className="mb-3 flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <div>
                <div className="font-medium">API Error</div>
                <div className="text-xs">{current.error}</div>
                <div className="text-xs text-red-500 mt-1">
                  Note: Endpoint placeholder — update <code className="bg-red-100 px-1 rounded">ANT_ENDPOINTS</code> in TallySync.tsx once real URL is confirmed.
                </div>
              </div>
            </div>
          )}

            {activeVoucher !== 'receipt' && activeVoucher !== 'payment' && current.loaded && !current.error && (
            <div className="space-y-4 mb-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-white bg-opacity-60 rounded-lg p-3 border border-current border-opacity-20">
                  <div className="text-xs opacity-70 mb-1">Total Records</div>
                  <div className="text-2xl font-bold">{current.count.toLocaleString()}</div>
                </div>
                <div className="bg-white bg-opacity-60 rounded-lg p-3 border border-current border-opacity-20">
                  <div className="text-xs opacity-70 mb-1">Total Amount</div>
                  <div className="text-2xl font-bold">
                    ₹{current.total.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </div>
                </div>
              </div>
              
              <div className="bg-indigo-50/50 p-3 rounded-lg border border-indigo-100">
                <h5 className="text-[10px] font-bold text-indigo-400 uppercase tracking-widest mb-2 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" /> Diagnostic Check
                </h5>
                <div className="grid grid-cols-3 gap-4 text-xs">
                  <div>
                    <span className="text-gray-500">Live Company ID:</span>
                    <code className="ml-2 bg-white px-1.5 py-0.5 rounded border border-indigo-100 text-indigo-700 font-mono">
                      {user?.companyId || user?.company_id || detectedCompanyId || import.meta.env.VITE_TALLY_COMPANY_ID || '69a95f9f5f297c00251a0e7f'}
                    </code>
                  </div>
                  <div>
                    <span className="text-gray-500">Voucher Type ID:</span>
                    <code className="ml-2 bg-white px-1.5 py-0.5 rounded border border-indigo-100 text-indigo-700 font-mono">
                      {detectedVoucherId || 'Not synced'}
                    </code>
                  </div>
                  <div>
                    <span className="text-gray-500">Source:</span>
                    <code className="ml-2 bg-white px-1.5 py-0.5 rounded border border-indigo-100 text-indigo-700 font-mono">
                      {(user?.companyId || user?.company_id) ? 'Login Profile' : detectedCompanyId ? 'Auto-detected' : 'Fallback Defaults'}
                    </code>
                  </div>
                </div>
              </div>

              {/* Debug Toggle */}
              <div className="mt-4 pt-4 border-t border-gray-100 flex items-center justify-between">
                <button 
                  onClick={() => setShowDebug(!showDebug)}
                  className="text-[10px] text-gray-400 hover:text-indigo-600 transition-colors uppercase tracking-widest font-bold flex items-center gap-2"
                >
                  {showDebug ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  {showDebug ? 'Hide Profile Data' : 'Show Profile Data'}
                </button>
                <span className="text-[10px] text-gray-300 font-medium">ANT Diagnostic v1.2</span>
              </div>
              
              {showDebug && (
                <div className="mt-2 p-3 bg-gray-900 rounded-lg border border-gray-800">
                  <pre className="text-[11px] text-indigo-300 font-mono leading-relaxed overflow-x-auto">
                    {JSON.stringify({ 
                      profile: user,
                      id_found: !!(user?.companyId || user?.company_id),
                      token_present: !!token 
                    }, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}

          {/* Table */}
          {activeVoucher !== 'receipt' && activeVoucher !== 'payment' && current.loaded && !current.error && current.data.length > 0 && (
            <div className="bg-white rounded-lg overflow-hidden border border-current border-opacity-20">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500 uppercase">#</th>
                      {columns.map((col) => (
                        <th key={col} className="px-3 py-2 text-left text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">
                          {col.replace(/_/g, ' ')}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {current.data.slice(0, 50).map((row, i) => (
                      <tr key={i} className="hover:bg-gray-50 transition">
                        <td className="px-3 py-2 text-gray-400 text-xs">{i + 1}</td>
                        {columns.map((col) => (
                          <td key={col} className="px-3 py-2 text-gray-800 whitespace-nowrap">
                            {String(row[col] ?? '—').slice(0, 60)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {current.data.length > 50 && (
                <div className="px-4 py-2 bg-gray-50 border-t text-xs text-gray-500 text-center">
                  Showing first 50 of {current.data.length} records
                </div>
              )}
            </div>
          )}

          {/* Receipt/Payment Info */}
          {(activeVoucher === 'receipt' || activeVoucher === 'payment') && (
            <div className="text-center py-8 text-sm opacity-50">
              Daily aggregate view is available in the main Tally Sync section below. 
              {activeVoucher === 'receipt' ? ' Total Sales Days: ' + receiptDays.length : ' Total Return Days: ' + paymentDays.length}
            </div>
          )}

          {/* Empty state */}
          {activeVoucher !== 'receipt' && activeVoucher !== 'payment' && current.loaded && !current.error && current.data.length === 0 && (
            <div className="text-center py-8 text-sm opacity-60">
              No {voucherConf.label.toLowerCase()} vouchers found for the selected date range.
            </div>
          )}

          {/* Not yet fetched */}
          {!current.loaded && !current.error && (
            <div className="text-center py-8 text-sm opacity-50">
              Click <strong>Fetch {voucherConf.label}</strong> to load data from AccountsNTax.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
function chunkArray<T>(array: T[], size: number): T[][] {
  const chunks = [];
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size));
  }
  return chunks;
}

// ─── Main TallySync Component ────────────────────────────────────────────────
export default function TallySync() {
  const [syncRecords, setSyncRecords] = useState<TallySyncRecord[]>([]);
  const [loading, setLoading]         = useState(false);
  const [error, setError]             = useState('');
  const [listError, setListError]     = useState('');
  const [success, setSuccess]         = useState('');
  const [activeTab, setActiveTab]     = useState<TallyRecordType>('purchase');
  const [filter, setFilter]           = useState<'all' | 'pending' | 'synced'>('pending');

  // Receipt sub-tab: separates the 4 receipt categories inside the Receipt tab
  type ReceiptSubTab = 'advance' | 'pending_receipt' | 'sales_receipt' | 'sales_return_receipt';
  const [receiptSubTab, setReceiptSubTab] = useState<ReceiptSubTab>('sales_receipt');
  
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().split('T')[0];
  });
  const [endDate, setEndDate] = useState<string>(() => new Date().toISOString().split('T')[0]);

  const RECEIPT_SUB_TABS: { key: ReceiptSubTab; label: string; description: string; color: string }[] = [
    { key: 'advance',              label: 'Advance',              description: 'Sales order advance receipts (ADV/order nos)', color: 'amber'  },
    { key: 'pending_receipt',      label: 'Pending Receipt',      description: 'RCP... receipts from payment_receipts table', color: 'orange' },
    { key: 'sales_receipt',        label: 'Sales Receipt',        description: 'INV... billing-time invoice payments',         color: 'blue'   },
    { key: 'sales_return_receipt', label: 'Sales Return Receipt', description: 'Receipts linked to sales returns',            color: 'purple' },
  ];

  // Derive the actual DB record_types to load per receipt sub-tab
  const receiptSubTabRecordTypes = (sub: ReceiptSubTab): string[] => {
    switch (sub) {
      case 'advance':
        return ['payment_receipt_advance'];
      // Pending Receipt = RCP... receipts from payment_receipts table
      case 'pending_receipt':
        return ['payment_receipt_pending']; 
      // Sales Receipt = INV... billing-time invoice payments
      case 'sales_receipt':
        return ['payment_receipt_sales', 'payment_receipt']; // include legacy type here as most are INV
      case 'sales_return_receipt':
        return ['payment_receipt_return'];
      default:
        return ['payment_receipt_pending'];
    }
  };

  // External API state
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [antToken, setAntToken]             = useState<string | null>(null);
  const [antUser, setAntUser]               = useState<any | null>(null);
  const [syncingId, setSyncingId]           = useState<string | null>(null);
  const [selectedIds, setSelectedIds]       = useState<string[]>([]);

  // New Daily Aggregate States
  const [receiptDays, setReceiptDays] = useState<any[]>([]);
  const [paymentDays, setPaymentDays] = useState<any[]>([]);

  const syncDailyAggregate = async (date: string, type: 'receipt' | 'payment') => {
    if (!antToken || !antUser) {
      setError('Please connect to Tally first');
      setShowLoginModal(true);
      return;
    }

    setLoading(true);
    setSyncingId(date);
    setError('');
    setSuccess('');

    try {
      const companyId = antUser?.companyId || antUser?.company_id || import.meta.env.VITE_TALLY_COMPANY_ID || '';
      const dayData = (type === 'receipt' ? receiptDays : paymentDays).find(d => d.date === date);
      
      if (!dayData || !dayData.records || dayData.records.length === 0) {
        throw new Error('No records found for this date');
      }

      let res;
      let payload;
      if (type === 'receipt') {
        payload = await mapDailySalesToAccountsNTax(date, dayData.records, companyId);
        res = await fetch(ANT_ENDPOINTS.receipt, {
          method: 'POST',
          headers: { 'Authorization': "Bearer " + antToken, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      } else {
        payload = await mapDailyReturnsToAccountsNTax(date, dayData.records, companyId);
        res = await fetch(ANT_ENDPOINTS.payment, {
          method: 'POST',
          headers: { 'Authorization': "Bearer " + antToken, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      }

      const json = await res.json();
      if (res.ok && json.success !== false) {
        setSuccess(`${type.charAt(0).toUpperCase() + type.slice(1)} aggregate synced for ${date}`);
        // Mark all records of that type on that day as synced in the local tally_sync table
        const recordTypes = type === 'receipt' ? ['sales'] : ['sales_return'];
        const { error: markError } = await supabase
          .from('tally_sync')
          .update({ sync_status: 'synced', synced_at: new Date().toISOString() })
          .eq('invoice_date', date)
          .in('record_type', recordTypes);
        
        if (markError) console.warn('Failed to mark records as synced:', markError);
        loadSyncRecords();
      } else {
        throw new Error(`${type} Sync Failed: ${json.msg || res.statusText}`);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
      setSyncingId(null);
    }
  };
  
  useEffect(() => {
    // Generate daily aggregates whenever syncRecords changes

    const salesRecords = syncRecords.filter(r => r.record_type === 'sales');
    const returnRecords = syncRecords.filter(r => r.record_type === 'sales_return');

    const groupToDays = (records: TallySyncRecord[]) => {
      const daysMap: Record<string, { date: string; count: number; total: number; records: TallySyncRecord[] }> = {};
      records.forEach(r => {
        const d = (r.invoice_date || '').split('T')[0];
        if (!d) return;
        if (!daysMap[d]) daysMap[d] = { date: d, count: 0, total: 0, records: [] };
        daysMap[d].count++;
        daysMap[d].total += Number(r.total_amount || 0);
        daysMap[d].records.push(r);
      });
      return Object.values(daysMap).sort((a, b) => b.date.localeCompare(a.date));
    };

    if (activeTab === 'sales') setReceiptDays(groupToDays(salesRecords));
    if (activeTab === 'sales_return' || activeTab === 'payment') setPaymentDays(groupToDays(returnRecords));
  }, [syncRecords, activeTab]);

  // Global counts for Analysis Panel
  const [globalStats, setGlobalStats] = useState<Record<string, { count: number; total: number }>>({});
  
  useEffect(() => {
    const fetchGlobalStats = async () => {
      let query = supabase.from('tally_sync').select('record_type, total_amount');
      
      if (startDate) query = query.gte('invoice_date', startDate + 'T00:00:00+05:30');
      if (endDate) query = query.lte('invoice_date', endDate + 'T23:59:59+05:30');
      
      const { data } = await query;
      if (!data) return;
      
      const stats: Record<string, { count: number; total: number }> = {};
      data.forEach((r: any) => {
        const type = r.record_type || 'unknown';
        if (!stats[type]) stats[type] = { count: 0, total: 0 };
        stats[type].count++;
        stats[type].total += Number(r.total_amount || 0);
      });
      setGlobalStats(stats);
    };
    fetchGlobalStats();
  }, [success, startDate, endDate]); // Refresh when something is generated, synced, or date changes


  const loadSyncRecords = async () => {
    if (loading) return;
    setLoading(true);
    setListError('');

    try {
      // Get the current active tab and sub-tab to ensure we use latest values
      const currentTab = String(activeTab).toLowerCase();
      const currentSubTab = receiptSubTab;
      
      let recordTypes: string[] = [];
      if (currentTab === 'receipt') {
        recordTypes = receiptSubTabRecordTypes(currentSubTab);
      } else if (currentTab === 'payment') {
        recordTypes = ['sales_return'];
      } else {
        recordTypes = [activeTab];
      }
      
      console.log(`[TallySync] Loading records for ${currentTab}/${currentSubTab}`, { recordTypes, filter, startDate, endDate });
      setSyncRecords([]); // Clear current list so user sees it's refreshing

      let query = supabase
        .from('tally_sync')
        .select('*')
        .in('record_type', recordTypes);

      if (filter !== 'all') {
        query = query.eq('sync_status', filter);
      }

      if (startDate) {
        query = query.gte('invoice_date', startDate + 'T00:00:00+05:30');
      }
      if (endDate) {
        query = query.lte('invoice_date', endDate + 'T23:59:59+05:30');
      }

      const { data, error: queryError } = await query.order('invoice_date', { ascending: false }).limit(10000);

      if (queryError) {
        console.error('[TallySync] Fetch Error:', queryError);
        setListError(`Query Error: ${queryError.message}. Details: ${queryError.details || 'None'}`);
        setSyncRecords([]); // Clear records on error to avoid confusion
        return;
      }

      console.log(`[TallySync] Found ${data?.length || 0} records`);
      setSyncRecords(data || []);
    } catch (err: any) {
      console.error('[TallySync] Unexpected Error:', err);
      setListError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSyncRecords();
    setSelectedIds([]); // Reset selection on tab/filter/sub-tab change
  }, [filter, activeTab, receiptSubTab]);

  const toggleSelect = (id: string) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === syncRecords.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(syncRecords.map(r => r.id));
    }
  };

  const processBulkVendorsAndItems = async (_records: TallySyncRecord[], companyId: string) => {

    // 1. Bulk Vendor Sync
    // Fetch ALL global vendors that currently have tally_sync = false
    const { data: unsyncedVendors, error: vendorErr } = await supabase
      .from('vendors')
      .select('*, cities:city_id(name, state)')
      .eq('tally_sync', false);
    if (vendorErr) throw vendorErr;

    if (unsyncedVendors && unsyncedVendors.length > 0) {
      console.log(`[ANT SYNC DEBUG] Bulk syncing ${unsyncedVendors.length} vendors concurrently...`);
      const vendorPromises = unsyncedVendors.map(async (vendor: any) => {
        // Double check status via Backend API before calling external AccountsNTax
        try {
          const { data: latestVendor } = await mastersApi.getVendorById(vendor.id);
          if (latestVendor?.tally_sync) {
            console.log(`[ANT SYNC DEBUG] Vendor ${vendor.name} already synced in backend. Skipping add-ledger.`);
            return vendor.id;
          }
        } catch (e) {
          console.warn(`[ANT SYNC DEBUG] Could not verify vendor ${vendor.name} status via API, proceeding anyway.`);
        }

        const isGstRegistered = !!vendor.gstin;
        const vendorPayload = {
          company: companyId,
          partyName: vendor.vendor_code ? `${vendor.vendor_code} ${vendor.name}` : vendor.name,
          ledgerGroup: "Retail Sundry Creditors",
          gstin: vendor.gstin || "",
          gst_registration_type: isGstRegistered ? "Regular" : "Unregistered",
          panNo: "",
          mobile: vendor.mobile || "",
          email: vendor.email || "",
          is_gst_applicable: false,
          tax_rate: "",
          gst_supply_type: "goods",
          address: {
            address: vendor.address || "",
            city: vendor.cities?.name || (() => {
              // Try to extract city from address if city_id is missing
              if (vendor.address) {
                const addr = vendor.address.toLowerCase();
                if (addr.includes('jaipur')) return 'Jaipur';
                if (addr.includes('delhi')) return 'Delhi';
                if (addr.includes('jodhpur')) return 'Jodhpur';
              }
              return "";
            })(),
            state: vendor.state || vendor.cities?.state || vendor.st_number || (() => {
              // Extract state code from GSTIN (first 2 digits)
              if (vendor.gstin && /^\d{2}/.test(vendor.gstin)) {
                const code = vendor.gstin.substring(0, 2);
                const stateMap: {[key: string]: string} = {
                  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
                  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
                  '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur',
                  '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal',
                  '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
                  '25': 'Daman & Diu', '26': 'Dadra & Nagar Haveli', '27': 'Maharashtra', '28': 'Andhra Pradesh',
                  '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu',
                  '34': 'Puducherry', '35': 'Andaman & Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh',
                  '38': 'Ladakh'
                };
                return stateMap[code] || code;
              }
              return "";
            })(),
            country: "India",
            pincode: vendor.pincode || ""
          },
          bank: {
            bankName: "",
            beneficiaryName: "",
            accountNumber: "",
            ifscCode: ""
          }
        };

        const vendorRes = await fetch(`${ANT_BASE}/clients/add-ledger`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${antToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(vendorPayload),
        });
        
        const vendorText = await vendorRes.text();
        let vendorJson: any = {};
        try { vendorJson = JSON.parse(vendorText); } catch (e) {}

        if (!vendorRes.ok || vendorJson.success === false) {
          const errMsg = (vendorJson.msg || vendorJson.error || '').toLowerCase();
          if (errMsg.includes('already exist') || errMsg.includes('duplicate')) {
            console.log(`[ANT SYNC DEBUG] Vendor ${vendor.name} already exists in AccountsNTax. Marking as synced.`);
            return vendor.id;
          }
          throw new Error(`Vendor ${vendor.name} failed: Status ${vendorRes.status}. Response: ${vendorText}`);
        }
        return vendor.id;
      });

      const syncedVendorIds = await Promise.all(vendorPromises);
      await Promise.all(syncedVendorIds.map(id => 
        supabase.from('vendors').update({ tally_sync: true }).eq('id', id)
      ));
      console.log(`[ANT SYNC DEBUG] Successfully bulk synced ${syncedVendorIds.length} vendors.`);
    }


  };


  const handleBulkSyncToAccountsNTax = async (idsToSync: string[] = selectedIds) => {
    if (idsToSync.length === 0) return;
    if (!antToken) {
      setError('Please connect to AccountsNTax first.');
      setShowLoginModal(true);
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');

    const companyId = antUser?.companyId || import.meta.env.VITE_TALLY_COMPANY_ID || "69a95f9f5f297c00251a0e7f";

    try {
      // Ensure we only process unique IDs
      const uniqueIds = Array.from(new Set(idsToSync));
      const recordsToSync = syncRecords.filter(r => uniqueIds.includes(r.id));
      
      console.log(`[ANT SYNC DEBUG] Starting bulk sync for ${recordsToSync.length} unique records. IDs:`, uniqueIds);

      // Step 1: Bulk sync all unsynced vendors first
      await processBulkVendorsAndItems(recordsToSync, companyId);

      // Step 2: Separate records by type
      const purchaseRecords       = recordsToSync.filter(r => r.record_type === 'purchase');
      const salesRecords          = recordsToSync.filter(r => r.record_type === 'sales');
      const purchaseReturnRecords = recordsToSync.filter(r => r.record_type === 'purchase_return');
      const salesReturnRecords    = recordsToSync.filter(r => r.record_type === 'sales_return');
      const receiptRecords        = recordsToSync.filter(r => ['payment_receipt', 'payment_receipt_advance', 'payment_receipt_pending', 'payment_receipt_return', 'payment_receipt_sales'].includes(r.record_type));

      // Step 3: Build all payloads concurrently
      const buildPurchasePayloads = purchaseRecords.map(async (record) => {
        if (record.sync_data) return { record, payload: record.sync_data };
        
        const { data: po, error: poErr } = await supabase
          .from('purchase_orders')
          .select('*, vendor:vendors(*), items:purchase_items(*, product_group:product_groups(*))')
          .eq('id', (record as any).purchase_id || record.po_id)
          .single();
        if (poErr) throw new Error("[PO " + record.invoice_number + "] " + poErr.message);
        const payload = await mapPurchaseToAccountsNTax(po);
        return { record, payload };
      });

      const buildSalesPayloads = salesRecords.map(async (record) => {
        if (record.sync_data) return { record, payload: record.sync_data };
        
        const { data: inv, error: invErr } = await supabase
          .from('sales_invoices')
          .select('*, items:sales_invoice_items(*)')
          .eq('id', record.invoice_id)
          .single();
        
        console.log(`[TALLY DEBUG] Raw Supabase Invoice Data for ${record.invoice_number}:`, inv);
        if (inv?.items) console.log(`[TALLY DEBUG] Found ${inv.items.length} items for ${record.invoice_number}`);
        else console.warn(`[TALLY DEBUG] NO items field found in Supabase response for ${record.invoice_number}`);

        if (invErr) throw new Error("[INV " + record.invoice_number + "] " + invErr.message);
        const payload = await mapSalesToAccountsNTax(inv);
        return { record, payload };
      });

      const buildPurchaseReturnPayloads = purchaseReturnRecords.map(async (record) => {
        if (record.sync_data) return { record, payload: record.sync_data };

        const query = supabase.from('purchase_returns').select('*, vendors(*), original_po:purchase_orders(*)');
        if (record.purchase_return_id) query.eq('id', record.purchase_return_id);
        else query.eq('return_number', record.invoice_number);
        
        const { data: pr, error: prErr } = await query.single();
        if (prErr) throw new Error("[PR " + record.invoice_number + "] " + prErr.message);
        
        const { data: items } = await supabase
          .from('purchase_return_items')
          .select('*, item:barcode_batches(mrp, gst_logic, product_group:product_groups(*))')
          .eq('return_id', pr.id);
        
        const payload = await generatePurchaseReturnTallyExportData({ ...pr, items, company_id: companyId });
        return { record, payload };
      });

      const buildSalesReturnPayloads = salesReturnRecords.map(async (record) => {
        if (record.sync_data) return { record, payload: record.sync_data };

        const query = supabase.from('sales_returns').select('*');
        if (record.sales_return_id) query.eq('id', record.sales_return_id);
        else query.eq('return_number', record.invoice_number);
        
        const { data: sr, error: srErr } = await query.single();
        if (srErr) throw new Error("[SR " + record.invoice_number + "] " + srErr.message);
        
        const { data: items } = await supabase
          .from('sales_return_items')
          .select('*, product_item(*, product_group(*))')
          .eq('return_id', sr.id);
        
        const payload = await generateSalesReturnTallyExportData({ ...sr, items, company_id: companyId });
        console.log(`[ANT SYNC DEBUG] Built NEW Payload for Record ${record.id}: SR_NUM=${sr.return_number}, Payload_CN_NUM=${payload.creditNoteNumber}`);
        return { record, payload };
      });

      const buildReceiptPayloads = receiptRecords.map(async (record) => {
        if (record.sync_data) return { record, payload: record.sync_data };
        const { data: receipt, error: rErr } = await supabase
          .from('payment_receipts')
          .select('*')
          .eq('id', record.receipt_id)
          .single();
        if (rErr) throw new Error("[Receipt " + record.invoice_number + "] " + rErr.message);
        const payload = await mapPaymentReceiptToAccountsNTax(receipt, companyId);
        return { record, payload };
      });

      const [purchaseResults, salesResults, pReturnResults, sReturnResults, receiptResults] = await Promise.all([
        Promise.allSettled(buildPurchasePayloads),
        Promise.allSettled(buildSalesPayloads),
        Promise.allSettled(buildPurchaseReturnPayloads),
        Promise.allSettled(buildSalesReturnPayloads),
        Promise.allSettled(buildReceiptPayloads),
      ]);

      const purchaseItems: { record: TallySyncRecord; payload: any }[] = [];
      const salesItems:    { record: TallySyncRecord; payload: any }[] = [];
      const pReturnItems:  { record: TallySyncRecord; payload: any }[] = [];
      const sReturnItems:  { record: TallySyncRecord; payload: any }[] = [];
      const receiptItems:  { record: TallySyncRecord; payload: any }[] = [];
      const buildErrors: string[] = [];

      purchaseResults.forEach(r => { if (r.status === 'fulfilled') purchaseItems.push(r.value); else buildErrors.push(r.reason?.message || String(r.reason)); });
      salesResults.forEach(r    => { if (r.status === 'fulfilled') salesItems.push(r.value);    else buildErrors.push(r.reason?.message || String(r.reason)); });
      pReturnResults.forEach(r  => { if (r.status === 'fulfilled') pReturnItems.push(r.value);  else buildErrors.push(r.reason?.message || String(r.reason)); });
      sReturnResults.forEach(r  => { if (r.status === 'fulfilled') sReturnItems.push(r.value);  else buildErrors.push(r.reason?.message || String(r.reason)); });
      receiptResults.forEach(r  => { if (r.status === 'fulfilled') receiptItems.push(r.value);  else buildErrors.push(r.reason?.message || String(r.reason)); });

      console.log(`[ANT SYNC DEBUG] Payloads ready: PR=${pReturnItems.length}, SR=${sReturnItems.length}. Checking for mirrored data...`);
      sReturnItems.forEach((it, idx) => console.log(`[ANT SYNC DEBUG] SR Item ${idx}: Rec_Inv=${it.record.invoice_number}, Payload_CN=${it.payload.creditNoteNumber}`));

      console.log("[ANT SYNC] Built: PUR=" + purchaseItems.length + ", SAL=" + salesItems.length + ", PR=" + pReturnItems.length + ", SR=" + sReturnItems.length + ", RCP=" + receiptItems.length + ". Errors=" + buildErrors.length);

      let successCount = 0;
      let failCount    = buildErrors.length;

      if (purchaseItems.length > 0) {
        const chunks = chunkArray(purchaseItems, 100);
        for (const chunk of chunks) {
          try {
            const batchPayload = { invoices: chunk.map(c => c.payload) };
            const res = await fetch(ANT_ENDPOINTS.purchase, {
              method: 'POST',
              headers: { 'Authorization': "Bearer " + antToken, 'Content-Type': 'application/json' },
              body: JSON.stringify(batchPayload),
            });
            const text = await res.text();
            let json: any = {}; try { json = JSON.parse(text); } catch (e) {}
            if (!res.ok || json.success === false) {
              const msg = (json.msg || json.error || '').toLowerCase();
              if (msg.includes('already exist') || msg.includes('duplicate')) { 
                await Promise.all(chunk.map(c => tallyApi.updateStatus(c.record.id, 'synced')));
                successCount += chunk.length;
                continue;
              }
              throw new Error("Batch Purchase Error: " + (json.msg || res.status));
            }
            await Promise.all(chunk.map(c => tallyApi.updateStatus(c.record.id, 'synced')));
            successCount += chunk.length;
          } catch (err: any) {
            failCount += chunk.length;
            console.error('[ANT SYNC] Purchase Batch failed:', err.message);
          }
        }
      }

      if (salesItems.length > 0) {
        const chunks = chunkArray(salesItems, 100);
        for (const chunk of chunks) {
          try {
            const batchPayload = { invoices: chunk.map(c => c.payload) };
            const res = await fetch(ANT_ENDPOINTS.sales, {
              method: 'POST',
              headers: { 'Authorization': "Bearer " + antToken, 'Content-Type': 'application/json' },
              body: JSON.stringify(batchPayload),
            });
            const text = await res.text();
            let json: any = {}; try { json = JSON.parse(text); } catch (e) {}
            if (!res.ok || json.success === false) {
              const msg = (json.msg || json.error || '').toLowerCase();
              if (msg.includes('already exist') || msg.includes('duplicate')) { 
                await Promise.all(chunk.map(c => tallyApi.updateStatus(c.record.id, 'synced')));
                successCount += chunk.length;
                continue;
              }
              throw new Error("Batch Sales Error: " + (json.msg || res.status));
            }
            await Promise.all(chunk.map(c => tallyApi.updateStatus(c.record.id, 'synced')));
            successCount += chunk.length;
          } catch (err: any) {
            failCount += chunk.length;
            console.error('[ANT SYNC] Sales Batch failed:', err.message);
          }
        }
      }

      if (pReturnItems.length > 0) {
        const processedPR = new Set<string>();
        const uniqueItems = pReturnItems.filter(item => {
          if (processedPR.has(item.record.invoice_number)) return false;
          processedPR.add(item.record.invoice_number);
          return true;
        });

        for (const item of uniqueItems) {
          try {
            const endpoint = ANT_ENDPOINTS.debit_note;
            const res = await fetch(endpoint, {
              method: 'POST',
              headers: { 'Authorization': "Bearer " + antToken, 'Content-Type': 'application/json' },
              body: JSON.stringify(item.payload),
            });
            const text = await res.text();
            let json: any = {}; try { json = JSON.parse(text); } catch (e) {}
            if (!res.ok || json.success === false) {
              const msg = (json.msg || json.error || '').toLowerCase();
              if (msg.includes('already exist') || msg.includes('duplicate')) { 
                await tallyApi.updateStatus(item.record.id, 'synced');
                successCount++;
                continue;
              }
              console.error("[ANT SYNC DEBIT NOTE] Failed Payload:", JSON.stringify(item.payload, null, 2));
              console.error("[ANT SYNC DEBIT NOTE] Server Response:", json);
              throw new Error("Debit Note Error: " + (json.msg || res.status));
            }
            await tallyApi.updateStatus(item.record.id, 'synced');
            successCount++;
          } catch (err: any) {
            failCount++;
            console.error('[ANT SYNC] Debit Note failed:', err.message);
          }
        }
      }

      if (sReturnItems.length > 0) {
        const processedNumbers = new Set<string>();
        const uniqueItems = sReturnItems.filter(item => {
          const invNum = item.record.invoice_number;
          if (processedNumbers.has(invNum)) {
            console.log("[ANT SYNC] Skipping duplicate Sales Return in this batch:", invNum);
            return false;
          }
          processedNumbers.add(invNum);
          return true;
        });

        for (const item of uniqueItems) {
          try {
            const endpoint = ANT_ENDPOINTS.sales_return || ANT_ENDPOINTS.credit_note;
            const res = await fetch(endpoint, {
              method: 'POST',
              headers: { 'Authorization': "Bearer " + antToken, 'Content-Type': 'application/json' },
              body: JSON.stringify(item.payload),
            });
            const text = await res.text();
            let json: any = {}; try { json = JSON.parse(text); } catch (e) {}
            if (!res.ok || json.success === false) {
              const msg = (json.msg || json.error || '').toLowerCase();
              if (msg.includes('already exist') || msg.includes('duplicate')) { 
                await tallyApi.updateStatus(item.record.id, 'synced');
                successCount++;
                continue;
              }
              console.error("[ANT SYNC CREDIT NOTE] Failed Payload:", JSON.stringify(item.payload, null, 2));
              console.error("[ANT SYNC CREDIT NOTE] Server Response:", json);
              throw new Error("Credit Note Error: " + (json.msg || res.status));
            }
            await tallyApi.updateStatus(item.record.id, 'synced');
            successCount++;
          } catch (err: any) {
            failCount++;
            console.error('[ANT SYNC] Credit Note failed:', err.message);
          }
        }
      }

      if (receiptItems.length > 0) {
        const chunks = chunkArray(receiptItems, 100);
        for (const chunk of chunks) {
          try {
            const batchPayload = { invoices: chunk.map(c => c.payload) };
            const endpoint = ANT_ENDPOINTS.receipt;
            const res = await fetch(endpoint, {
              method: 'POST',
              headers: { 'Authorization': "Bearer " + antToken, 'Content-Type': 'application/json' },
              body: JSON.stringify(batchPayload),
            });
            const text = await res.text();
            let json: any = {}; try { json = JSON.parse(text); } catch (e) {}
            if (!res.ok || json.success === false) {
              const msg = (json.msg || json.error || '').toLowerCase();
              if (msg.includes('already exist') || msg.includes('duplicate')) { 
                await Promise.all(chunk.map(c => tallyApi.updateStatus(c.record.id, 'synced')));
                successCount += chunk.length;
                continue;
              }
              throw new Error("Batch Receipt Error: " + (json.msg || res.status));
            }
            await Promise.all(chunk.map(c => tallyApi.updateStatus(c.record.id, 'synced')));
            successCount += chunk.length;
          } catch (err: any) {
            failCount += chunk.length;
            console.error('[ANT SYNC] Receipt Batch failed:', err.message);
          }
        }
      }

      setSyncingId(null);
      setLoading(false);
      setSelectedIds([]);
      loadSyncRecords();

      if (failCount > 0 && successCount === 0) setError("Failed to sync all " + failCount + " items.");
      else if (failCount > 0) setError("Synced " + successCount + " items, but " + failCount + " failed.");
      else setSuccess("Successfully bulk-synced " + successCount + " items.");

    } catch (err: any) {
      setError("Sync Failed: " + err.message);
      setSyncingId(null);
      setLoading(false);
    }
  };

  const handleSyncToAccountsNTax = async (record: TallySyncRecord) => {
    // Redirect single sync through the bulk process
    await handleBulkSyncToAccountsNTax([record.id]);
  };

  const handleLoginSuccess = (token: string, user: { name: string; email: string; companyId?: string; company_id?: string }) => {
    setAntToken(token);
    setAntUser(user);
    setShowLoginModal(false);
  };

  const handleDisconnect = () => {
    setAntToken(null);
    setAntUser(null);
  };

  const generateSalesSyncRecords = async () => {
    setLoading(true);
    setError('');
    setSuccess('');

    try {
      let invoiceQuery = supabase
        .from('sales_invoices')
        .select(`
          *,
          customer(*),
          salesman(*),
          floor_details(*),
          salesOrder:sales_orders(order_number),
          advance_applications:sales_order_advance_applications(
            amount_applied,
            advance:sales_order_advances(
              receipt_number,
              salesOrder:sales_orders(order_number)
            )
          ),
          coupon_applications:credit_coupon_applications(
            amount_applied,
            coupon:credit_coupons(coupon_no)
          ),
          credit_note_applications:sales_invoice_credit_note_applications(
            amount_applied,
            credit_note:sales_returns(return_number)
          ),
          sales_returns(total_return_amount),
          items:sales_invoice_items (
            *,
            product_item (
              *,
              product_group (*)
            )
          )
        `)
        .order('invoice_date', { ascending: false });

      // Apply date range filter if set
      if (startDate) invoiceQuery = invoiceQuery.gte('invoice_date', startDate + 'T00:00:00+05:30');
      if (endDate)   invoiceQuery = invoiceQuery.lte('invoice_date', endDate + 'T23:59:59+05:30');

      const { data: invoices, error: invoiceError } = await invoiceQuery.limit(15000);

      if (invoiceError) throw invoiceError;

      // 0. Build a global lookup map for broken advance links
      const { data: allAdvances } = await supabase
        .from('sales_order_advances')
        .select('id, receipt_number, salesOrder:sales_orders(order_number)');
      
      const globalOrderMap: Record<string, string> = {};
      (allAdvances || []).forEach((adv: any) => {
        const orderNum = adv.salesOrder?.order_number;
        if (orderNum) {
          if (adv.receipt_number) globalOrderMap[String(adv.receipt_number).trim()] = String(orderNum).trim();
          globalOrderMap[adv.id] = String(orderNum).trim();
        }
      });

      // 1. Handle Sales Invoice Vouchers
      const { data: existingSalesSyncs } = await supabase
        .from('tally_sync')
        .select('invoice_number')
        .eq('record_type', 'sales');
      const existingSalesNumbers = new Set((existingSalesSyncs || []).map((s: any) => s.invoice_number));
      
      // 2. Handle Receipt Vouchers (INV... billing-time payments → Sales Receipt sub-tab)
      const { data: existingReceiptSyncs } = await supabase
        .from('tally_sync')
        .select('invoice_number')
        .in('record_type', ['payment_receipt_sales', 'payment_receipt_pending', 'payment_receipt']);
      const existingReceiptNumbers = new Set((existingReceiptSyncs || []).map((s: any) => s.invoice_number));

      const seenSalesInBatch = new Set<string>();
      const seenReceiptInBatch = new Set<string>();
      
      const syncPayloads: any[] = [];
      
      for (const invoice of (invoices || [])) {
        // Add Sales Record if missing
        if (!existingSalesNumbers.has(invoice.invoice_number) && !seenSalesInBatch.has(invoice.invoice_number)) {
          seenSalesInBatch.add(invoice.invoice_number);
          const tallyData = await mapSalesToAccountsNTax(invoice);
          syncPayloads.push({
            record_type: 'sales',
            invoice_id: invoice.id,
            invoice_number: invoice.invoice_number || `INV-${invoice.id.slice(0, 8)}`,
            invoice_date: invoice.invoice_date || new Date().toISOString(),
            customer_name: invoice.customer_name || '',
            customer_mobile: invoice.customer_mobile || '',
            total_amount: tallyData.totalAmount,
            sync_data: tallyData,
            sync_status: 'pending',
          });
        }

        // Add Receipt Record if invoice is not in sync yet.
        // We now process ALL invoices to ensure receipts are generated for everything,
        // even those fully settled via returns. mapInvoiceToReceipt handles the actual zero-amount skips.
        if (!existingReceiptNumbers.has(invoice.invoice_number) && !seenReceiptInBatch.has(invoice.invoice_number)) {
          seenReceiptInBatch.add(invoice.invoice_number);
          // Stored as payment_receipt_sales — visible under "Sales Receipt" sub-tab (INV numbers)
          const tallyReceiptData = await mapInvoiceToReceipt(invoice, antUser?.companyId || import.meta.env.VITE_TALLY_COMPANY_ID || "69a95f9f5f297c00251a0e7f", globalOrderMap);
          // mapInvoiceToReceipt returns null when settlementAmount <= 0 (no actual payment recorded).
          // Skip inserting a receipt sync record for such invoices — they have nothing to sync.
          if (tallyReceiptData === null) {
            console.warn(`[TALLY SYNC] Skipping receipt for ${invoice.invoice_number} — zero settlement amount (no payments recorded).`);
          } else {
            syncPayloads.push({
              record_type: 'payment_receipt_sales',
              invoice_id: invoice.id,
              invoice_number: invoice.invoice_number || `INV-${invoice.id.slice(0, 8)}`,
              invoice_date: invoice.invoice_date || new Date().toISOString(),
              customer_name: invoice.customer_name || '',
              customer_mobile: invoice.customer_mobile || '',
              total_amount: tallyReceiptData.partyDetail?.[0]?.entryAmount || invoice.net_payable || invoice.total_amount,
              sync_data: tallyReceiptData,
              sync_status: 'pending',
            });
          }
        }
      }

      if (syncPayloads.length === 0) {
        setSuccess('All found records are already synced.');
        setLoading(false);
        return;
      }

      let created = 0;
      if (syncPayloads.length > 0) {
        const targetUrlSize = 100;
        for (let j = 0; j < syncPayloads.length; j += targetUrlSize) {
          const payloadChunk = syncPayloads.slice(j, j + targetUrlSize);
          const { error: insertError } = await supabase.from('tally_sync').insert(payloadChunk);
          if (!insertError) created += payloadChunk.length;
        }
      }

      setSuccess(`Generated ${created} new sync records (Sales & Receipts)`);
      await loadSyncRecords();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const generateAdvanceSyncRecords = async () => {
    setLoading(true);
    setError('');
    setSuccess('');

    try {
      // Fetch all advances
      let advQuery = supabase
        .from('sales_order_advances')
        .select('*, salesOrder:sales_orders(order_number, customer:customers(name, mobile))')
        .order('created_at', { ascending: false });

      // Apply date range filter if set
      if (startDate) advQuery = advQuery.gte('created_at', startDate + 'T00:00:00+05:30');
      if (endDate)   advQuery = advQuery.lte('created_at', endDate + 'T23:59:59+05:30');

      const { data: advances, error: advError } = await advQuery.limit(2000);

      if (advError) throw advError;

      // Build global map for consistency
      const globalOrderMap: Record<string, string> = {};
      (advances || []).forEach((adv: any) => {
        const orderNum = adv.salesOrder?.order_number;
        if (orderNum) {
          if (adv.receipt_number) globalOrderMap[String(adv.receipt_number).trim()] = String(orderNum).trim();
          globalOrderMap[adv.id] = String(orderNum).trim();
        }
      });

      const { data: existingSyncs } = await supabase
        .from('tally_sync')
        .select('invoice_number')
        .eq('record_type', 'payment_receipt_advance');
      const existingReceiptNumbers = new Set((existingSyncs || []).map((s: any) => s.invoice_number));

      const syncPayloads: any[] = [];
      const companyId = antUser?.companyId || import.meta.env.VITE_TALLY_COMPANY_ID || "69a95f9f5f297c00251a0e7f";

      const seenInBatch = new Set<string>();

      for (const adv of (advances || [])) {
        const invoiceNum = adv.receipt_number || `ADV-${adv.id.slice(0, 8)}`;
        if (!existingReceiptNumbers.has(invoiceNum) && !seenInBatch.has(invoiceNum)) {
          seenInBatch.add(invoiceNum);
          const tallyData = await mapOrderAdvanceToReceipt(adv, companyId, globalOrderMap);
          syncPayloads.push({
            record_type: 'payment_receipt_advance',
            invoice_id: null,
            receipt_id: null, // Set to null for advances to avoid FK constraint with payment_receipts table
            invoice_number: invoiceNum,
            invoice_date: adv.created_at || new Date().toISOString(),
            customer_name: adv.salesOrder?.customer?.name || 'Customer',
            customer_mobile: adv.salesOrder?.customer?.mobile || '',
            total_amount: adv.amount,
            sync_data: tallyData,
            sync_status: 'pending',
          });
        }
      }

      if (syncPayloads.length === 0) {
        setSuccess('All advances are already synced.');
        setLoading(false);
        return;
      }

      const { error: insertError } = await supabase.from('tally_sync').insert(syncPayloads);
      if (insertError) throw insertError;

      setSuccess(`Generated ${syncPayloads.length} new advance sync records`);
      await loadSyncRecords();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const generateMultiReceiptSyncRecords = async () => {
    setLoading(true);
    setError('');
    setSuccess('');

    try {
      let receiptQuery = supabase
        .from('payment_receipts')
        .select(`
          *,
          items:payment_receipt_items(
            *,
            invoice:sales_invoices(invoice_number)
          )
        `)
        .order('receipt_date', { ascending: false });

      // Apply date range filter if set
      if (startDate) receiptQuery = receiptQuery.gte('receipt_date', startDate);
      if (endDate)   receiptQuery = receiptQuery.lte('receipt_date', endDate);

      const { data: receipts, error: rError } = await receiptQuery.limit(2000);

      if (rError) throw rError;

      // Check for already-synced RCP records (Pending Receipt sub-tab)
      const { data: existingSyncs } = await supabase
        .from('tally_sync')
        .select('invoice_number')
        .in('record_type', ['payment_receipt_pending', 'payment_receipt']);
      const existingReceiptNumbers = new Set((existingSyncs || []).map((s: any) => s.invoice_number));

      const syncPayloads: any[] = [];
      const companyId = antUser?.companyId || import.meta.env.VITE_TALLY_COMPANY_ID || "69a95f9f5f297c00251a0e7f";

      for (const receipt of (receipts || [])) {
        if (!existingReceiptNumbers.has(receipt.receipt_number)) {
          // Format items for mapper
          const formattedReceipt = {
            ...receipt,
            items: (receipt.items || []).map((it: any) => ({
              ...it,
              invoice_number: it.invoice?.invoice_number || 'INV'
            }))
          };
          const tallyData = await mapPaymentReceiptToAccountsNTax(formattedReceipt, companyId);
          syncPayloads.push({
            record_type: 'payment_receipt_pending',  // RCP... receipts — Pending Receipt sub-tab
            invoice_id: null,
            receipt_id: receipt.id,
            invoice_number: receipt.receipt_number || `REC-${receipt.id.slice(0, 8)}`,
            invoice_date: receipt.receipt_date || new Date().toISOString(),
            customer_name: receipt.customer_name || 'Customer',
            customer_mobile: receipt.customer_mobile || '',
            total_amount: receipt.amount_received,
            sync_data: tallyData,
            sync_status: 'pending',
          });
        }
      }

      if (syncPayloads.length === 0) {
        setSuccess('All payment receipts are already synced.');
        setLoading(false);
        return;
      }

      const { error: insertError } = await supabase.from('tally_sync').insert(syncPayloads);
      if (insertError) throw insertError;

      setSuccess(`Generated ${syncPayloads.length} new payment receipt sync records`);
      await loadSyncRecords();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const generatePurchaseSyncRecords = async () => {
    setLoading(true);
    setError('');
    setSuccess('');

    try {
      // Fire both queries in parallel: POs (with items + vendor embedded) and existing sync IDs
      let poQuery = supabase
        .from('purchase_orders')
        .select(`
          *,
          vendors (id, name, gstin, state_code),
          purchase_items (*, product_groups(*), colors(*), sizes(*)),
          purchase_order_items (*, product_groups(*))
        `)
        .order('order_date', { ascending: false });

      // Apply date range filter if set
      if (startDate) poQuery = poQuery.gte('order_date', startDate);
      if (endDate)   poQuery = poQuery.lte('order_date', endDate);

      const [poResult, syncResult] = await Promise.all([
        poQuery.limit(15000),
        supabase
          .from('tally_sync')
          .select('po_id')
          .eq('record_type', 'purchase'),
      ]);

      if (poResult.error) throw poResult.error;
      if (syncResult.error) throw syncResult.error;

      const purchaseOrders = poResult.data || [];
      if (purchaseOrders.length === 0) {
        setSuccess('No purchase records found to sync.');
        setLoading(false);
        return;
      }

      const existingPoIds = new Set((syncResult.data || []).map((s: any) => s.po_id));
      const unsyncedPOs   = purchaseOrders.filter((po: any) => !existingPoIds.has(po.id));

      if (unsyncedPOs.length === 0) {
        setSuccess('All found purchase records are already synced.');
        setLoading(false);
        return;
      }

      const syncPayloads: any[] = [];
      const errors: string[]    = [];
      const skipped = purchaseOrders.length - unsyncedPOs.length;

      for (const po of unsyncedPOs) {
        try {
          // Vendors are now embedded — use them directly
          const vendorObj  = po.vendors || po.vendor;
          const vendorName = vendorObj?.name || '';

          // Items are embedded — choose which table based on PO number prefix
          const isPurchaseInvoice = (po.po_number || '').startsWith('PI');
          const rawItems = isPurchaseInvoice
            ? (po.purchase_items || []).map((item: any) => ({
                ...item,
                product_group: item.product_groups,
                product_groups: item.product_groups,
                quantity: item.quantity || 0,
                total_cost: (item.cost_per_item || 0) * (item.quantity || 0),
              }))
            : (po.purchase_order_items || []).map((item: any) => ({
                ...item,
                cost_per_item: item.rate || (item.total / (item.quantity || 1)),
                product_group: item.product_groups,
                product_groups: item.product_groups,
                colors: null,
                sizes: null,
                quantity: item.quantity || 0,
                total_cost: item.total || 0,
              }));

          const enrichedPO = {
            ...po,
            purchase_items: rawItems,
            vendor: vendorObj,
            vendors: vendorObj,
          };

          const tallyData = await mapPurchaseToAccountsNTax(enrichedPO);
          syncPayloads.push({
            record_type: 'purchase',
            po_id: po.id,
            invoice_number: po.invoice_number || po.po_number,
            invoice_date: po.order_date,
            customer_name: vendorName,
            customer_mobile: '',
            total_amount: tallyData.amount,
            sync_data: tallyData,
            sync_status: 'pending',
          });
        } catch (itemErr: any) {
          errors.push(`${po.po_number}: ${itemErr.message}`);
        }
      }

      let created = 0;
      if (syncPayloads.length > 0) {
        // Fire all insert batches in parallel
        const targetUrlSize = 200;
        const insertChunks: any[][] = [];
        for (let j = 0; j < syncPayloads.length; j += targetUrlSize) insertChunks.push(syncPayloads.slice(j, j + targetUrlSize));
        const insertResults = await Promise.all(insertChunks.map(chunk => supabase.from('tally_sync').insert(chunk)));
        insertResults.forEach(({ error: insertError }, idx) => {
          if (!insertError) created += insertChunks[idx].length;
          else errors.push(`Bulk Insert Error: ${insertError.message}`);
        });
      }

      setSuccess(`Found ${purchaseOrders.length} purchase records → Created: ${created}, Skipped: ${skipped}, Failed: ${errors.length}`);
      if (errors.length > 0) setError(`Errors: ${errors.slice(0, 3).join(' | ')}`);
      loadSyncRecords();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const generatePurchaseReturnSyncRecords = async () => {
    setLoading(true);
    setError('');
    setSuccess('');

    try {
      let prQuery = supabase
        .from('purchase_returns')
        .select('*, vendors(*), original_po:purchase_orders(*)')
        .in('status', ['sent', 'completed', 'confirmed', 'draft'])
        .order('return_date', { ascending: false });

      // Apply date range filter if set
      if (startDate) prQuery = prQuery.gte('return_date', startDate);
      if (endDate)   prQuery = prQuery.lte('return_date', endDate);

      const { data: purchaseReturns, error: prError } = await prQuery.limit(15000);

      if (prError) throw prError;

      if (!purchaseReturns || purchaseReturns.length === 0) {
        setSuccess('No completed purchase returns found to sync.');
        setLoading(false);
        return;
      }

      const { data: existingSyncs, error: syncError } = await supabase
        .from('tally_sync')
        .select('invoice_number')
        .eq('record_type', 'purchase_return');
      if (syncError) throw syncError;

      const existingReturnNumbers = new Set((existingSyncs || []).map((s: any) => s.invoice_number));
      const seenInBatch           = new Set<string>();
      const unsyncedReturns       = purchaseReturns.filter((pr: any) => {
        if (existingReturnNumbers.has(pr.return_number) || seenInBatch.has(pr.return_number)) return false;
        seenInBatch.add(pr.return_number);
        return true;
      });

      if (unsyncedReturns.length === 0) {
        setSuccess('All found purchase returns are already synced.');
        setLoading(false);
        return;
      }

      const returnIds = unsyncedReturns.map((pr: any) => pr.id);
      const itemsMap  = new Map<string, any[]>();

      if (returnIds.length > 0) {
        const chunkSize = 50;
        for (let i = 0; i < returnIds.length; i += chunkSize) {
          const chunkIds = returnIds.slice(i, i + chunkSize);
          const { data: prItems, error: itemsErr } = await supabase
            .from('purchase_return_items')
            .select(`
              *,
              item:barcode_batches (
                mrp,
                gst_logic,
                product_groups (*)
              )
            `)
            .in('return_id', chunkIds);
          if (!itemsErr && prItems) {
            prItems.forEach((item: any) => {
              if (!itemsMap.has(item.return_id)) itemsMap.set(item.return_id, []);
              itemsMap.get(item.return_id)!.push(item);
            });
          }
        }
      }

      const syncPayloads: any[] = [];
      const errors: string[]    = [];
      let skipped = purchaseReturns.length - unsyncedReturns.length;

      for (const pr of unsyncedReturns) {
        try {
          const enrichedPR = { ...pr, items: itemsMap.get(pr.id) || [] };
          const tallyData  = await generatePurchaseReturnTallyExportData(enrichedPR);
          syncPayloads.push({
            record_type: 'purchase_return',
            invoice_id: null,
            po_id: null,
            purchase_return_id: pr.id,
            invoice_number: pr.return_number,
            invoice_date: pr.return_date,
            customer_name: pr.vendors?.name || '',
            customer_mobile: '',
            total_amount: tallyData.amount, // Use the amount from the generated payload
            sync_data: tallyData,
            sync_status: 'pending',
          });
        } catch (itemErr: any) {
          errors.push(`${pr.return_number}: ${itemErr.message}`);
        }
      }

      let created = 0;
      if (syncPayloads.length > 0) {
        const targetUrlSize = 100;
        for (let j = 0; j < syncPayloads.length; j += targetUrlSize) {
          const payloadChunk = syncPayloads.slice(j, j + targetUrlSize);
          const { error: insertError } = await supabase.from('tally_sync').insert(payloadChunk);
          if (!insertError) created += payloadChunk.length;
          else errors.push(`Bulk Insert Error: ${insertError.message}`);
        }
      }

      setSuccess(`Found ${purchaseReturns.length} return records → Created: ${created}, Skipped: ${skipped}, Failed: ${errors.length}`);
      if (errors.length > 0) setError(`Errors: ${errors.slice(0, 3).join(' | ')}`);
      loadSyncRecords();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const generateSalesReturnReceiptSyncRecords = async () => {
    setLoading(true);
    setError('');
    setSuccess('');

    try {
      // 1. Fetch sales returns
      let srReceiptQuery = supabase
        .from('sales_returns')
        .select('*')
        .order('return_date', { ascending: false });

      // Apply date range filter if set
      if (startDate) srReceiptQuery = srReceiptQuery.gte('return_date', startDate);
      if (endDate)   srReceiptQuery = srReceiptQuery.lte('return_date', endDate);

      const { data: allSalesReturns, error: srError } = await srReceiptQuery.limit(2000);

      if (srError) throw srError;

      // Include ALL returns for receipt generation.
      // Returns with coupons will issue a 'New Ref' for the coupon.
      // Returns without coupons (approvals) will issue an 'Agst Ref' to close the original invoice balance.
      const salesReturns = (allSalesReturns || []);

      if (!salesReturns || salesReturns.length === 0) {
        setSuccess('No sales returns found.');
        setLoading(false);
        return;
      }

      // 2. Check for existing sync records of type 'payment_receipt_return'
      const { data: existingSyncs, error: syncError } = await supabase
        .from('tally_sync')
        .select('invoice_number')
        .eq('record_type', 'payment_receipt_return');
      if (syncError) throw syncError;

      const existingNumbers = new Set((existingSyncs || []).map((s: any) => s.invoice_number));
      // We process all unsynced returns. For those without coupons (like approval returns), 
      // we still want them in the 'Sales Return' tab, though they won't appear in the 'Receipt' tab.
      const unsyncedReturns = salesReturns.filter((sr: any) => !existingNumbers.has(sr.return_number));

      if (unsyncedReturns.length === 0) {
        // Only show this specific message if we are sure there's absolutely nothing new.
        // We will continue to the next check to be safe.
      }

      const syncPayloads: any[] = [];
      const companyId = antUser?.companyId || import.meta.env.VITE_TALLY_COMPANY_ID || "69a95f9f5f297c00251a0e7f";

      // Fetch actual coupon amounts for these returns
      const srIds = unsyncedReturns.map((sr: any) => sr.id);
      let couponsMap = new Map<string, number>();
      
      if (srIds.length > 0) {
        const chunkSize = 100;
        for (let i = 0; i < srIds.length; i += chunkSize) {
          const chunk = srIds.slice(i, i + chunkSize);
          const { data: coupons } = await supabase
            .from('credit_coupons')
            .select('original_sales_return_id, amount')
            .in('original_sales_return_id', chunk);
            
          if (coupons) {
             coupons.forEach((c: any) => {
                 couponsMap.set(c.original_sales_return_id, Number(c.amount || 0));
             });
          }
        }
      }

      for (const sr of unsyncedReturns) {
        try {
          const actualCouponAmount = couponsMap.has(sr.id) ? couponsMap.get(sr.id)! : null;
          const tallyData = await mapReturnCouponToReceipt(sr, companyId, actualCouponAmount);
          syncPayloads.push({
            record_type: 'payment_receipt_return',
            invoice_id: null,
            po_id: null,
            sales_return_id: sr.id,
            invoice_number: sr.return_number,
            invoice_date: sr.return_date,
            customer_name: sr.customer_name || '',
            customer_mobile: sr.customer_mobile || '',
            total_amount: sr.total_return_amount || 0,
            sync_data: tallyData,
            sync_status: 'pending',
          });
        } catch (err: any) {
          console.error(`[Coupon Sync Error] ${sr.return_number}:`, err);
        }
      }

      if (syncPayloads.length > 0) {
        const { error: insertError } = await supabase.from('tally_sync').insert(syncPayloads);
        if (insertError) throw insertError;
        setSuccess(`Generated ${syncPayloads.length} new sales return receipt records.`);
      } else {
        setSuccess('No new coupon receipts to generate.');
      }
      loadSyncRecords();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const generateSalesReturnSyncRecords = async () => {
    setLoading(true);
    setError('');
    setSuccess('');

    try {
      let srQuery = supabase
        .from('sales_returns')
        .select('*')
        .order('return_date', { ascending: false });

      // Apply date range filter if set
      if (startDate) srQuery = srQuery.gte('return_date', startDate);
      if (endDate)   srQuery = srQuery.lte('return_date', endDate);

      const { data: salesReturns, error: srError } = await srQuery.limit(15000);

      if (srError) throw srError;

      if (!salesReturns || salesReturns.length === 0) {
        setSuccess('No sales returns found to sync.');
        setLoading(false);
        return;
      }

      const { data: existingSyncs, error: syncError } = await supabase
        .from('tally_sync')
        .select('invoice_number')
        .eq('record_type', 'sales_return');
      if (syncError) throw syncError;

      const existingNumbers = new Set((existingSyncs || []).map((s: any) => s.invoice_number));
      const seenInBatch     = new Set<string>();
      const unsyncedReturns = salesReturns.filter((sr: any) => {
        if (existingNumbers.has(sr.return_number) || seenInBatch.has(sr.return_number)) return false;
        seenInBatch.add(sr.return_number);
        return true;
      });

      if (unsyncedReturns.length === 0) {
        setSuccess('All sales returns are already synced.');
        setLoading(false);
        return;
      }

      // Fetch items for all unsynced returns in one go
      const returnIds = unsyncedReturns.map((sr: any) => sr.id);
      const { data: allItems, error: itemsErr } = await supabase
        .from('sales_return_items')
        .select('*, product_item(*, product_group(*))')
        .in('return_id', returnIds);

      const itemsMap = new Map<string, any[]>();
      if (!itemsErr && allItems) {
        allItems.forEach((item: any) => {
          if (!itemsMap.has(item.return_id)) itemsMap.set(item.return_id, []);
          itemsMap.get(item.return_id)!.push(item);
        });
      }

      const syncPayloads: any[] = [];
      const errors: string[]    = [];

      for (const sr of unsyncedReturns) {
        try {
          const enrichedSR = { 
            ...sr, 
            items: itemsMap.get(sr.id) || [], 
            company_id: antUser?.companyId || import.meta.env.VITE_TALLY_COMPANY_ID || "69a95f9f5f297c00251a0e7f" 
          };
          const tallyData  = await generateSalesReturnTallyExportData(enrichedSR);
          syncPayloads.push({
            record_type: 'sales_return',
            invoice_id: null,
            po_id: null,
            sales_return_id: sr.id,
            invoice_number: sr.return_number,
            invoice_date: sr.return_date,
            customer_name: sr.customer_name || '',
            customer_mobile: sr.customer_mobile || '',
            total_amount: sr.total_return_amount || 0,
            sync_data: tallyData,
            sync_status: 'pending',
          });
        } catch (itemErr: any) {
          errors.push(`${sr.return_number}: ${itemErr.message}`);
        }
      }

      let created = 0;
      if (syncPayloads.length > 0) {
        const chunkSize = 100;
        for (let j = 0; j < syncPayloads.length; j += chunkSize) {
          const chunk = syncPayloads.slice(j, j + chunkSize);
          const { error: insertError } = await supabase.from('tally_sync').insert(chunk);
          if (insertError) throw new Error(`Bulk Insert Error: ${insertError.message}`);
          created += chunk.length;
        }
      }

      const errorsMsg = errors.length > 0 ? ` Errors: ${errors.join('; ')}` : '';
      setSuccess(`Found ${unsyncedReturns.length} return records → Created: ${created}, Skipped: ${unsyncedReturns.length - syncPayloads.length}, Failed: ${errors.length}.${errorsMsg}`);
      if (errors.length > 0) setError(`Errors: ${errors.join('; ')}`);
      loadSyncRecords();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const downloadJSON = (record: TallySyncRecord) => {
    if (record.sync_data) {
      const type = record.record_type.replace(/_/g, '-');
      downloadTallyJSON(record.sync_data, `tally-${type}-${record.invoice_number}.json`);
    }
  };

  const downloadDailyJSON = async (date: string, type: 'receipt' | 'payment') => {
    const companyId = antUser?.companyId || antUser?.company_id || import.meta.env.VITE_TALLY_COMPANY_ID || '';
    const dayData = (type === 'receipt' ? receiptDays : paymentDays).find(d => d.date === date);
    
    if (!dayData || !dayData.records || dayData.records.length === 0) {
      setError('No records found for this date');
      return;
    }

    let payload;
    if (type === 'receipt') {
      payload = await mapDailySalesToAccountsNTax(date, dayData.records, companyId);
    } else {
      payload = await mapDailyReturnsToAccountsNTax(date, dayData.records, companyId);
    }
    
    downloadTallyJSON(payload, `tally-${type}-aggregate-${date}.json`);
  };

  const markAsSynced = async (recordId: string) => {
    setError('');
    setSuccess('');
    try {
      const { error: updateError } = await supabase
        .from('tally_sync')
        .update({ sync_status: 'synced', synced_at: new Date().toISOString() })
        .eq('id', recordId);
      if (updateError) throw updateError;
      setSuccess('Marked as synced successfully');
      loadSyncRecords();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const markAsPending = async (recordId: string) => {
    setError('');
    setSuccess('');
    try {
      const { error: updateError } = await supabase
        .from('tally_sync')
        .update({ sync_status: 'pending', synced_at: null })
        .eq('id', recordId);
      if (updateError) throw updateError;
      setSuccess('Marked as pending successfully');
      loadSyncRecords();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRemoveSyncData = async () => {
    let tabName: string;
    let recordTypes: string[];
    if (activeTab === 'receipt') {
      const subConf = RECEIPT_SUB_TABS.find(s => s.key === receiptSubTab)!;
      tabName = subConf.label;
      recordTypes = receiptSubTabRecordTypes(receiptSubTab);
      // Aggressively include legacy type if clearing pending receipts
      if (receiptSubTab === 'pending_receipt') {
        recordTypes = [...recordTypes, 'payment_receipt'];
      }
    } else if (activeTab === 'payment') {
      tabName = 'Payment';
      recordTypes = ['sales_return'];
    } else {
      tabName = activeTab.replace(/_/g, ' ');
      recordTypes = [activeTab];
    }
    if (!window.confirm(`Are you sure you want to completely clear all ${tabName} sync records? You will need to regenerate them.`)) {
      return;
    }
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const { error: delError } = await supabase
        .from('tally_sync')
        .delete()
        .in('record_type', recordTypes);
      
      if (delError) throw delError;
      
      setSuccess(`Successfully cleared all ${tabName} sync records.`);
      loadSyncRecords();
      setSelectedIds([]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const downloadCSV = () => {
    if (syncRecords.length === 0) {
      setError('No records to download');
      return;
    }

    const headers = [
      'Type',
      'Invoice/PO Number',
      'Date',
      'Customer/Vendor',
      'Amount',
      'Status',
      'Synced At'
    ];

    const csvContent = [
      headers.join(','),
      ...syncRecords.map(r => [
        r.record_type,
        `"${r.invoice_number}"`,
        r.invoice_date ? r.invoice_date.split('T')[0] : '-',
        `"${r.customer_name || 'N/A'}"`,
        Math.round(Number(r.total_amount || 0)),
        r.sync_status,
        r.synced_at ? r.synced_at.split('T')[0] : '-'
      ].join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `tally_sync_${filter}_${activeTab}_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="max-w-7xl mx-auto">
      {/* Login Modal */}
      {showLoginModal && (
        <LoginModal
          onClose={() => setShowLoginModal(false)}
          onSuccess={handleLoginSuccess}
        />
      )}

      <div className="bg-white rounded-xl shadow-lg p-8">
        {/* ── Header ── */}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center">
            <FileJson className="w-8 h-8 text-blue-600 mr-3" />
            <div>
              <h2 className="text-3xl font-bold text-gray-800">Tally Sync</h2>
              <p className="text-sm text-gray-600 mt-1">Export invoice data grouped by product groups for Tally integration</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* External Tally Sync button */}
            {antToken ? (
              <div className="flex items-center gap-2 px-4 py-2 bg-green-50 border border-green-200 rounded-lg">
                <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                <span className="text-green-700 text-sm font-medium">Connected</span>
              </div>
            ) : (
              <button
                onClick={() => setShowLoginModal(true)}
                className="px-5 py-2.5 bg-gradient-to-r from-indigo-600 to-blue-600 text-white rounded-lg hover:from-indigo-700 hover:to-blue-700 flex items-center gap-2 font-medium shadow-sm transition"
              >
                <Link className="w-4 h-4" />
                Tally Sync
              </button>
            )}

            {/* Generate records button */}
            <button
              onClick={async () => {
                if (activeTab === 'sales') await generateSalesSyncRecords();
                else if (activeTab === 'purchase') await generatePurchaseSyncRecords();
                else if (activeTab === 'purchase_return') await generatePurchaseReturnSyncRecords();
                else if (activeTab === 'receipt') {
                  // Generate only the relevant sub-tab records
                  if (receiptSubTab === 'advance') await generateAdvanceSyncRecords();
                  else if (receiptSubTab === 'pending_receipt') await generateMultiReceiptSyncRecords(); // RCP... from payment_receipts table
                  else if (receiptSubTab === 'sales_receipt') await generateSalesSyncRecords();           // INV... billing-time payments
                  else if (receiptSubTab === 'sales_return_receipt') { 
                    await generateSalesReturnSyncRecords(); 
                    await generateSalesReturnReceiptSyncRecords(); 
                  }
                }
                else await generateSalesReturnSyncRecords();
              }}
              disabled={loading}
              className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 flex items-center transition"
            >
              {loading ? (
                <><Loader className="w-5 h-5 mr-2 animate-spin" /> Generating...</>
              ) : (
                <><RefreshCw className="w-5 h-5 mr-2" /> Generate Sync Records</>
              )}
            </button>

            {/* Clear records button */}
            <button
              onClick={handleRemoveSyncData}
              disabled={loading}
              className="px-4 py-3 bg-red-50 text-red-600 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 flex items-center transition"
              title={`Clear all ${activeTab.replace('_', ' ')} sync records`}
            >
              <Trash2 className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ── External API Analysis Panel ── */}
        {antToken && antUser && (
          <AnalysisPanel
            token={antToken}
            user={antUser}
            onDisconnect={handleDisconnect}
            activeTab={activeTab as any}
            receiptDays={receiptDays}
            paymentDays={paymentDays}
            globalStats={globalStats}
          />
        )}


        {/* ── Tabs & Filters ── */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div className="flex bg-gray-100 p-1 rounded-xl shadow-inner overflow-x-auto max-w-full">
            {(['sales', 'purchase', 'purchase_return', 'sales_return', 'receipt', 'payment'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setActiveTab(t as any)}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition whitespace-nowrap ${
                  activeTab === t ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                {t.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 bg-white border border-gray-200 rounded-lg px-3 py-1.5 shadow-sm">
              <Calendar className="w-4 h-4 text-gray-400" />
              <input 
                type="date" 
                value={startDate} 
                onChange={(e) => setStartDate(e.target.value)}
                className="text-xs font-medium focus:outline-none bg-transparent"
              />
              <span className="text-gray-300">to</span>
              <input 
                type="date" 
                value={endDate} 
                onChange={(e) => setEndDate(e.target.value)}
                className="text-xs font-medium focus:outline-none bg-transparent"
              />
              <button 
                onClick={loadSyncRecords}
                disabled={loading}
                className="ml-1 px-3 py-1.5 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 transition shadow-sm disabled:opacity-50 flex items-center gap-1.5 text-xs font-bold"
                title="Apply Date Filter"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Search
              </button>
              {(startDate || endDate) && (
                <button 
                  onClick={() => {
                    setStartDate('');
                    setEndDate('');
                    // loadSyncRecords will be called by useEffect if we don't call it here
                  }}
                  className="p-1.5 text-gray-400 hover:text-gray-600 transition"
                  title="Clear Dates"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Debug info */}
            <div className="text-[10px] text-gray-400 font-mono bg-gray-50 px-2 py-1 rounded border border-dashed">
              Filter: {startDate || 'None'} to {endDate || 'None'}
            </div>

            <div className="flex bg-gray-50 p-1 rounded-lg border">
              {(['all', 'pending', 'synced'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold uppercase tracking-wider transition ${
                    filter === f ? 'bg-white text-indigo-600 shadow-sm border border-indigo-100' : 'text-gray-400 hover:text-gray-600'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            <button
              onClick={downloadCSV}
              disabled={syncRecords.length === 0}
              className="bg-green-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-green-700 transition flex items-center gap-2 shadow-sm disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              CSV
            </button>

            {selectedIds.length > 0 && (activeTab === 'purchase' || activeTab === 'sales' || activeTab === 'purchase_return' || activeTab === 'sales_return' || activeTab === 'receipt') && (
              <button
                onClick={() => handleBulkSyncToAccountsNTax()}
                disabled={loading}
                className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700 transition flex items-center gap-2 shadow-md animate-in fade-in slide-in-from-right-2"
              >
                <Link className="w-4 h-4" />
                Push {selectedIds.length} to AccountsNTax
              </button>
            )}
          </div>
        </div>

        {/* ── Alerts ── */}
        {error && (
          <div className="mb-4 bg-red-50 text-red-600 p-4 rounded-lg flex items-center border border-red-100 animate-in slide-in-from-top-2">
            <AlertCircle className="w-5 h-5 mr-2" /> {error}
          </div>
        )}
        {listError && (
          <div className="mb-4 bg-orange-50 text-orange-600 p-4 rounded-lg flex items-center border border-orange-100">
            <AlertCircle className="w-5 h-5 mr-2" /> {listError}
          </div>
        )}
        {success && (
          <div className="mb-4 bg-green-50 text-green-600 p-4 rounded-lg flex items-center border border-green-100 animate-in slide-in-from-top-2 text-sm">
            <Check className="w-5 h-5 mr-2" /> {success}
          </div>
        )}

        {/* ── Receipt Sub-Tabs (visible only when Receipt main tab is active) ── */}
        {activeTab === 'receipt' && (
          <div className="mb-5">
            {/* Sub-tab strip */}
            <div className="flex gap-2 flex-wrap">
              {RECEIPT_SUB_TABS.map((sub) => {
                const colorMap: Record<string, string> = {
                  amber:  'bg-amber-500  text-white border-amber-500',
                  orange: 'bg-orange-500 text-white border-orange-500',
                  blue:   'bg-blue-600   text-white border-blue-600',
                  purple: 'bg-purple-600 text-white border-purple-600',
                };
                const inactiveMap: Record<string, string> = {
                  amber:  'text-amber-600  border-amber-200  bg-amber-50  hover:bg-amber-100',
                  orange: 'text-orange-600 border-orange-200 bg-orange-50 hover:bg-orange-100',
                  blue:   'text-blue-600   border-blue-200   bg-blue-50   hover:bg-blue-100',
                  purple: 'text-purple-600 border-purple-200 bg-purple-50 hover:bg-purple-100',
                };
                const isActive = receiptSubTab === sub.key;
                return (
                  <button
                    key={sub.key}
                    onClick={() => setReceiptSubTab(sub.key)}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 text-sm font-semibold transition-all shadow-sm ${
                      isActive ? colorMap[sub.color] + ' shadow-md scale-[1.02]' : inactiveMap[sub.color]
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${isActive ? 'bg-white' : 'bg-current opacity-60'}`} />
                    {sub.label}
                    <span className={`ml-1 text-[10px] font-normal opacity-75 hidden sm:inline`}>{sub.description}</span>
                  </button>
                );
              })}
            </div>

            {/* Active sub-tab info banner */}
            {(() => {
              const sub = RECEIPT_SUB_TABS.find(s => s.key === receiptSubTab)!;
              const bannerColor: Record<string, string> = {
                amber:  'bg-amber-50  border-amber-200  text-amber-800',
                orange: 'bg-orange-50 border-orange-200 text-orange-800',
                blue:   'bg-blue-50   border-blue-200   text-blue-800',
                purple: 'bg-purple-50 border-purple-200 text-purple-800',
              };
              const dotColor: Record<string, string> = {
                amber:  'bg-amber-400',
                orange: 'bg-orange-400',
                blue:   'bg-blue-500',
                purple: 'bg-purple-500',
              };
              return (
                <div className={`mt-3 flex items-center gap-2 px-4 py-2 rounded-lg border text-xs font-medium ${bannerColor[sub.color]}`}>
                  <span className={`w-2 h-2 rounded-full ${dotColor[sub.color]} flex-shrink-0`} />
                  <span>
                    <strong>{sub.label}:</strong> {sub.description}
                    {' — '}
                    <span className="font-normal">Use the <strong>Generate Sync Records</strong> button above to populate this sub-tab with records.</span>
                  </span>
                </div>
              );
            })()}
          </div>
        )}

        {/* ── Daily Aggregate Table for Payment ── */}
        {(activeTab === 'payment') ? (
          <div className="space-y-4 animate-in fade-in duration-500">
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
               <div className="bg-gray-50 px-4 py-3 border-b flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-5 h-5 text-indigo-600" />
                    <h3 className="font-bold text-gray-900">Daily Payments (Returns)</h3>
                  </div>
               </div>
               <div className="overflow-x-auto">
                 <table className="w-full text-sm">
                   <thead className="bg-gray-50/50">
                     <tr>
                        <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-widest">Date</th>
                        <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-widest">Records</th>
                        <th className="px-6 py-3 text-right text-xs font-bold text-gray-500 uppercase tracking-widest">Total Amount</th>
                        <th className="px-6 py-3 text-right text-xs font-bold text-gray-500 uppercase tracking-widest">Actions</th>
                     </tr>
                   </thead>
                   <tbody className="divide-y divide-gray-100">
                      {paymentDays.map((day) => (
                        <tr key={day.date} className="hover:bg-gray-50 transition">
                          <td className="px-6 py-4 font-medium text-gray-900">{day.date}</td>
                          <td className="px-6 py-4 text-gray-500">{day.count} records</td>
                          <td className="px-6 py-4 text-right font-bold text-gray-900">₹{day.total.toLocaleString()}</td>
                          <td className="px-6 py-4 text-right">
                            <div className="flex justify-end gap-2">
                              <button
                                onClick={() => downloadDailyJSON(day.date, activeTab as any)}
                                className="px-3 py-2 bg-blue-50 text-blue-600 border border-blue-200 rounded-lg text-xs font-semibold hover:bg-blue-100 transition flex items-center gap-2"
                                title="Download JSON"
                              >
                                <Download className="w-3.5 h-3.5" />
                                JSON
                              </button>
                              <button
                                onClick={() => syncDailyAggregate(day.date, activeTab as any)}
                                disabled={loading || syncingId === day.date}
                                className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50 transition flex items-center gap-2"
                              >
                                {syncingId === day.date ? <Loader className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                                Sync Day
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {paymentDays.length === 0 && (
                        <tr>
                          <td colSpan={4} className="px-6 py-12 text-center text-gray-400 italic">
                            No data found for the current date range.
                          </td>
                        </tr>
                      )}
                   </tbody>
                 </table>
               </div>
            </div>
          </div>
        ) : loading && syncRecords.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 opacity-50">
            <Loader className="w-10 h-10 text-indigo-600 animate-spin mb-3" />
            <p className="text-sm">Loading records...</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-gray-100 shadow-sm">
            <table className="w-full border-collapse">
              <thead className="bg-gray-50/50 border-b">
                <tr>
                  <th className="px-4 py-3 text-left w-10">
                    <input
                      type="checkbox"
                      className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                      checked={syncRecords.length > 0 && selectedIds.length === syncRecords.length}
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-widest">
                    {activeTab === 'sales' ? 'Invoice' : activeTab === 'purchase' ? 'PO/Invoice' : activeTab === 'receipt' ? 'Voucher #' : 'Return No'}
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-widest">Date</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-widest">
                    {activeTab === 'purchase' ? 'Vendor' : 'Customer'}
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-widest">
                    {activeTab === 'receipt' ? 'Analysis' : 'Amount'}
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-widest">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-widest">Synced At</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-500 uppercase tracking-widest">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-100">
                {syncRecords.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-gray-400 text-sm italic">
                      No records found matching your current filters.
                    </td>
                  </tr>
                ) : (
                  syncRecords.map((record) => (
                    <tr 
                      key={record.id} 
                      className={`hover:bg-gray-50 transition group ${selectedIds.includes(record.id) ? 'bg-indigo-50/30' : ''}`}
                    >
                      <td className="px-4 py-4">
                        <input
                          type="checkbox"
                          className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                          checked={selectedIds.includes(record.id)}
                          onChange={() => toggleSelect(record.id)}
                        />
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-sm font-semibold text-gray-900">
                        {record.invoice_number}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-600">
                        {new Date(record.invoice_date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
                      </td>
                      <td className="px-4 py-4">
                        <div className="text-sm text-gray-900">{record.customer_name || 'N/A'}</div>
                        {record.customer_mobile && (
                          <div className="text-xs text-gray-500">{record.customer_mobile}</div>
                        )}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="text-sm font-bold text-gray-900">
                          ₹{Math.round(Number(record.total_amount)).toLocaleString('en-IN')}
                        </div>
                        {activeTab === 'receipt' && record.sync_data?.partyDetail && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {record.sync_data.partyDetail
                              .filter((pd: any) => pd.transactionType === 'credit')
                              .map((pd: any, idx: number) => (
                                <span key={idx} className="bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded text-[10px] font-bold border border-blue-100">
                                  {pd.ledger.replace('Retail ', '')}: {pd.entryAmount}
                                </span>
                              ))
                            }
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
                          record.sync_status === 'synced'
                            ? 'bg-green-100 text-green-800'
                            : record.sync_status === 'failed'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-yellow-100 text-yellow-800'
                        }`}>
                          {record.sync_status.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-900">
                          {record.synced_at ? new Date(record.synced_at).toLocaleString() : '-'}
                        </div>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-right text-sm font-medium">
                        <div className="flex justify-end gap-2">
                          {/* Push to AccountsNTax button (All supported types) */}
                          {(activeTab === 'purchase' || activeTab === 'sales' || activeTab === 'purchase_return' || activeTab === 'sales_return' || activeTab === 'receipt' || activeTab === 'payment_receipt') && (
                            <button
                              onClick={() => handleSyncToAccountsNTax(record)}
                              disabled={!!syncingId}
                              className="text-indigo-600 hover:text-indigo-900 p-2 rounded hover:bg-indigo-50 disabled:opacity-50"
                              title="Push to AccountsNTax"
                            >
                              {syncingId === record.id ? (
                                <Loader className="w-5 h-5 animate-spin" />
                              ) : (
                                <Link className="w-5 h-5" />
                              )}
                            </button>
                          )}

                          <button
                            onClick={() => downloadJSON(record)}
                            className="text-blue-600 hover:text-blue-900 p-2 rounded hover:bg-blue-50"
                            title="Download JSON"
                          >
                            <Download className="w-5 h-5" />
                          </button>
                          {record.sync_status === 'pending' ? (
                            <button
                              onClick={() => markAsSynced(record.id)}
                              className="text-green-600 hover:text-green-900 p-2 rounded hover:bg-green-50"
                              title="Mark as Synced"
                            >
                              <Check className="w-5 h-5" />
                            </button>
                          ) : (
                            <button
                              onClick={() => markAsPending(record.id)}
                              className="text-yellow-600 hover:text-yellow-900 p-2 rounded hover:bg-yellow-50"
                              title="Mark as Pending"
                            >
                              <RefreshCw className="w-5 h-5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
