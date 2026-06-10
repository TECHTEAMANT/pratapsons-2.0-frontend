import { useEffect, useMemo, useState } from 'react';
import { Download, Search, RefreshCw, Printer, HandCoins } from 'lucide-react';
import { reportsApi, salesOrdersApi, creditCouponsApi } from '../lib/api';
import { downloadCSV } from '../utils/csv';
import { usePermissions } from '../hooks/usePermissions';

type WalletLedgerRow = {
  entry_type: 'Credit' | 'Debit';
  type: 'Advance' | 'Credit Coupon';
  mobile: string;
  name: string;
  transaction_date: string;
  transaction_amount: number;
  original_amount: number;
  remaining_amount: number;
  invoice_no: string;
  reference: string;
  external_no: string;
  original_id?: string;
  instrument_id?: string;
};

export default function WalletLedger() {
  const [rows, setRows] = useState<WalletLedgerRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(50);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  const { roleName } = usePermissions();
  const isAdminOrSubAdmin = roleName === 'Admin' || roleName === 'Sub-Admin';

  const [adjustingRow, setAdjustingRow] = useState<WalletLedgerRow | null>(null);
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustMode, setAdjustMode] = useState('Cash');
  const [adjustNotes, setAdjustNotes] = useState('');
  const [adjustLoading, setAdjustLoading] = useState(false);

  const [search, setSearch] = useState('');
  const [type, setType] = useState<'all' | 'Advance' | 'Credit Coupon'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const totalPages = useMemo(() => Math.max(1, Math.ceil(total / limit)), [total, limit]);

  const load = async (targetPage = page) => {
    try {
      setLoading(true);
      setError('');
      const res = await reportsApi.walletLedger({
        search: search || undefined,
        type: type === 'all' ? undefined : type,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        page: targetPage,
        limit,
      });
      if (!res.success) throw new Error(res.message || 'Failed to load wallet ledger');

      const payload = res.data as any;
      setRows(Array.isArray(payload?.data) ? payload.data : []);
      setTotal(Number(payload?.total || 0));
      setPage(Number(payload?.page || targetPage));
    } catch (e: any) {
      setError(e.message || 'Failed to load');
      setRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      load(1);
    }, 500);
    return () => clearTimeout(t);
  }, [search, type, startDate, endDate]);

  useEffect(() => {
    load(1);
  }, []);

  const handlePrint = () => window.print();

  const handleExportCSV = async () => {
    try {
      setLoading(true);
      // Fetch all data for export, regardless of pagination limit
      const res = await reportsApi.walletLedger({
        search: search || undefined,
        type: type === 'all' ? undefined : type,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        page: 1,
        limit: 1000000, // Large number to get all records
      });
      
      if (!res.success) throw new Error(res.message || 'Failed to fetch export data');
      
      const payload = res.data as any;
      const exportRows = Array.isArray(payload?.data) ? payload.data : [];

      if (exportRows.length === 0) {
        alert('No data to export');
        return;
      }

      const headers = ['Instrument', 'Number', 'Mobile No', 'Name', 'Date', 'Original Amt', 'Transaction', 'Type', 'Remaining Balance', 'Invoice/Ref'];
      const csvRows = exportRows.map((r: any) => [
        r.type,
        r.external_no,
        r.mobile,
        r.name,
        new Date(r.transaction_date).toLocaleDateString(),
        r.original_amount,
        r.transaction_amount,
        r.entry_type,
        r.remaining_amount,
        r.invoice_no || r.reference || ''
      ]);
      
      const filename = `wallet-ledger-${new Date().toISOString().split('T')[0]}`;
      downloadCSV(filename, headers, csvRows);
    } catch (err: any) {
      alert(err.message || 'Failed to export');
    } finally {
      setLoading(false);
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustingRow) return;
    try {
      setAdjustLoading(true);
      if (adjustingRow.type === 'Credit Coupon') {
        const res = await creditCouponsApi.adjust(adjustingRow.external_no, {
          amount: adjustAmount,
          payment_mode: adjustMode,
          notes: adjustNotes,
        });
        if (!res.success) throw new Error(res.message);
      } else {
        // For advances, we need the original ID. Since we added it to the query, it should be available.
        const id = adjustingRow.original_id || adjustingRow.instrument_id;
        if (!id) throw new Error('Missing instrument ID');
        const res = await salesOrdersApi.adjustAdvance(id, {
          amount: adjustAmount,
          payment_mode: adjustMode,
          notes: adjustNotes,
        });
        if (!res.success) throw new Error(res.message);
      }
      setAdjustingRow(null);
      setAdjustAmount('');
      setAdjustNotes('');
      load();
    } catch (err: any) {
      alert(err.message || 'Failed to adjust');
    } finally {
      setAdjustLoading(false);
    }
  };

  return (
    <div className="w-full">
      <div className="bg-white rounded-xl shadow-lg p-6 print:shadow-none print:p-0">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-6 print:hidden">
          <div>
            <h2 className="text-2xl font-bold text-gray-800">Wallet Ledger (Transaction Log)</h2>
            <p className="text-sm text-gray-600">Detailed history of Advance and Credit Coupon usage</p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => load(1)}
              className="px-3 py-2 bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200 flex items-center gap-2 font-semibold"
              disabled={loading}
            >
              <RefreshCw className="w-4 h-4" />
              Refresh
            </button>
            <button
              onClick={handleExportCSV}
              className="px-3 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 flex items-center gap-2 font-semibold"
            >
              <Download className="w-4 h-4" />
              Export
            </button>
            <button
              onClick={handlePrint}
              className="px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2 font-semibold"
            >
              <Printer className="w-4 h-4" />
              Print
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4 print:hidden">
          <div className="md:col-span-2">
            <label className="text-xs font-bold text-gray-600 uppercase">Search</label>
            <div className="relative">
              <Search className="absolute left-3 top-3 text-gray-400 w-4 h-4" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Mobile / Name / Reference / Invoice / Coupon/Receipt No"
                className="w-full pl-9 pr-3 py-2 border-2 border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-gray-600 uppercase">Type</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as any)}
              className="w-full px-3 py-2 border-2 border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
            >
              <option value="all">All</option>
              <option value="Advance">Advance</option>
              <option value="Credit Coupon">Credit Coupon</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-bold text-gray-600 uppercase">Start</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 border-2 border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-gray-600 uppercase">End</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 border-2 border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
              />
            </div>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 border-2 border-red-200 bg-red-50 text-red-700 rounded-lg print:hidden">
            {error}
          </div>
        )}

        <div className="overflow-x-auto border-2 border-gray-200 rounded-lg">
          <table className="w-full min-w-[1000px]">
            <thead className="bg-gradient-to-r from-slate-100 to-slate-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Instrument</th>
                <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Mobile No</th>
                <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Name</th>
                <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Date</th>
                <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Original Amt</th>
                <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Transaction (Cr/Dr)</th>
                <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase font-black">Remaining Balance</th>
                <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Invoice/Ref</th>
                {isAdminOrSubAdmin && (
                  <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Action</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y-2 divide-gray-100">
              {loading && (
                <tr>
                  <td className="px-4 py-6 text-center text-gray-500" colSpan={isAdminOrSubAdmin ? 9 : 8}>
                    Loading...
                  </td>
                </tr>
              )}
              {!loading && rows.length === 0 && (
                <tr>
                  <td className="px-4 py-6 text-center text-gray-500" colSpan={isAdminOrSubAdmin ? 9 : 8}>
                    No records found
                  </td>
                </tr>
              )}
              {!loading &&
                rows.map((r, idx) => (
                  <tr key={`${r.type}-${r.external_no}-${idx}`} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <span className={`px-2 py-1 rounded text-xs font-bold ${
                        r.type === 'Advance' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {r.type}
                      </span>
                      <div className="text-[10px] text-gray-500 font-mono mt-1">{r.external_no}</div>
                    </td>
                    <td className="px-4 py-3 font-semibold">{r.mobile}</td>
                    <td className="px-4 py-3">{r.name}</td>
                    <td className="px-4 py-3 text-sm text-gray-700">
                      {(r.transaction_date) ? new Date(r.transaction_date).toLocaleDateString('en-IN') : '-'}
                    </td>
                    <td className="px-4 py-3 text-right text-gray-600">
                      ₹{Number(r.original_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className={`px-4 py-3 text-right font-bold ${
                      r.entry_type === 'Credit' ? 'text-emerald-600' : 'text-rose-600'
                    }`}>
                      {r.entry_type === 'Credit' ? '+' : ''}₹{Number(r.transaction_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-3 text-right font-black text-slate-900 bg-slate-50/50">
                      ₹{Number(r.remaining_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-700 max-w-[200px]">
                      <div className="font-mono text-xs font-bold">{r.invoice_no !== '-' ? r.invoice_no : ''}</div>
                      <div className="text-[10px] truncate">{r.reference}</div>
                    </td>
                    {isAdminOrSubAdmin && (
                      <td className="px-4 py-3 text-center">
                        {r.entry_type === 'Credit' && Number(r.remaining_amount) > 0 ? (
                          <button
                            onClick={() => {
                              setAdjustingRow(r);
                              setAdjustAmount(r.remaining_amount.toString());
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded text-xs font-bold"
                          >
                            <HandCoins className="w-3 h-3" />
                            Adjust / Payout
                          </button>
                        ) : null}
                      </td>
                    )}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between mt-4 print:hidden">
          <div className="text-sm text-gray-600">
            Total: <span className="font-bold">{total}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                const next = Math.max(1, page - 1);
                setPage(next);
                load(next);
              }}
              disabled={loading || page <= 1}
              className="px-3 py-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-50 font-semibold"
            >
              Prev
            </button>
            <span className="text-sm font-semibold text-gray-700">
              Page {page} / {totalPages}
            </span>
            <button
              onClick={() => {
                const next = Math.min(totalPages, page + 1);
                setPage(next);
                load(next);
              }}
              disabled={loading || page >= totalPages}
              className="px-3 py-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-50 font-semibold"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Adjust Modal */}
      {adjustingRow && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6">
            <h3 className="text-xl font-bold mb-1">Adjust {adjustingRow.type}</h3>
            <p className="text-sm text-gray-500 mb-6 font-mono">{adjustingRow.external_no}</p>

            <form onSubmit={handleAdjust} className="space-y-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">Max Available Balance</label>
                <div className="p-3 bg-slate-50 border-2 border-slate-100 rounded-lg text-lg font-black text-slate-800">
                  ₹{Number(adjustingRow.remaining_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">Payout Amount</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={adjustingRow.remaining_amount}
                  value={adjustAmount}
                  onChange={(e) => setAdjustAmount(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-gray-200 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none font-bold"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">Payment Mode</label>
                <select
                  value={adjustMode}
                  onChange={(e) => setAdjustMode(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-gray-200 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none"
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Card">Card</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">Remarks / Reason</label>
                <textarea
                  value={adjustNotes}
                  onChange={(e) => setAdjustNotes(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-gray-200 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none"
                  rows={2}
                  placeholder="e.g. Customer requested cash refund"
                  required
                />
              </div>

              <div className="flex items-center gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setAdjustingRow(null)}
                  className="flex-1 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg font-bold"
                  disabled={adjustLoading}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-bold flex items-center justify-center gap-2"
                  disabled={adjustLoading}
                >
                  {adjustLoading ? 'Processing...' : 'Confirm Payout'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

