import React, { useState, useEffect } from 'react';
import { vouchersApi } from '../lib/api';
import { Ticket, Search, CheckCircle, Clock, Link as LinkIcon, RefreshCw } from 'lucide-react';

interface Voucher {
  id: string;
  voucher_code: string;
  discount_master_id: string;
  discount_master?: {
    discount_name: string;
    discount_value: number;
    discount_type: string;
  };
  is_redeemed: boolean;
  redeemed_at?: string;
  redeemed_in_invoice_id?: string;
  redeemed_in_invoice?: {
    invoice_number: string;
  };
  expiry_date?: string;
  created_at: string;
}

export default function VoucherManagement() {
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({
    voucher_code: '',
    is_redeemed: 'all', // 'all', 'yes', 'no'
  });

  useEffect(() => {
    loadVouchers();
  }, []);

  const loadVouchers = async () => {
    setLoading(true);
    setError('');
    try {
      const params: any = {};
      if (filters.voucher_code) params.voucher_code = filters.voucher_code;
      if (filters.is_redeemed !== 'all') params.is_redeemed = filters.is_redeemed === 'yes';

      const res = await vouchersApi.findAll(params);
      if (!res.success) throw new Error(res.message || 'Failed to load vouchers');
      setVouchers(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleFilterChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setFilters({ ...filters, [e.target.name]: e.target.value });
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    loadVouchers();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center">
          <Ticket className="w-8 h-8 text-purple-600 mr-3" />
          <div>
            <h3 className="text-2xl font-bold text-gray-800">Voucher Management</h3>
            <p className="text-sm text-gray-600">View and track all generated discount vouchers</p>
          </div>
        </div>
        <button
          onClick={loadVouchers}
          disabled={loading}
          className="p-2 text-purple-600 hover:bg-purple-50 rounded-lg transition border-2 border-purple-100"
        >
          <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="bg-white p-4 rounded-lg shadow-sm border-2 border-gray-100 flex flex-wrap gap-4 items-end">
        <form onSubmit={handleSearch} className="flex-1 min-w-[200px]">
          <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Voucher Code</label>
          <div className="relative">
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
            <input
              type="text"
              name="voucher_code"
              placeholder="Search by code..."
              value={filters.voucher_code}
              onChange={handleFilterChange}
              className="w-full pl-10 pr-4 py-2 border-2 border-gray-200 rounded-lg focus:ring-2 focus:ring-purple-500 outline-none transition-all"
            />
          </div>
        </form>

        <div className="w-48">
          <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Status</label>
          <select
            name="is_redeemed"
            value={filters.is_redeemed}
            onChange={handleFilterChange}
            className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:ring-2 focus:ring-purple-500"
          >
            <option value="all">All Status</option>
            <option value="no">Available</option>
            <option value="yes">Redeemed</option>
          </select>
        </div>

        <button
          onClick={loadVouchers}
          className="px-6 py-2 bg-purple-600 text-white rounded-lg font-bold hover:bg-purple-700 transition shadow-md"
        >
          Apply Filters
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border-2 border-red-300 text-red-700 p-3 rounded-lg">
          {error}
        </div>
      )}

      {loading ? (
        <div className="text-center py-12">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-purple-600"></div>
        </div>
      ) : vouchers.length === 0 ? (
        <div className="bg-white rounded-lg shadow-md p-12 text-center border-2 border-dashed border-gray-300">
          <Ticket className="w-16 h-16 mx-auto mb-4 text-gray-300" />
          <p className="text-lg text-gray-600">No vouchers found</p>
          <p className="text-sm text-gray-400">Generate vouchers from the Discounts tab</p>
        </div>
      ) : (
        <div className="bg-white rounded-lg shadow-md overflow-hidden border-2 border-gray-100">
          <table className="w-full">
            <thead className="bg-gradient-to-r from-purple-100 to-pink-100">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Code</th>
                <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Discount Master</th>
                <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Value</th>
                <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Status</th>
                <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Redeemed In</th>
                <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Expiry</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {vouchers.map((voucher) => (
                <tr key={voucher.id} className="hover:bg-purple-50 transition-colors">
                  <td className="px-4 py-3 font-mono font-bold text-purple-700">{voucher.voucher_code}</td>
                  <td className="px-4 py-3 text-gray-800">
                    <div className="font-semibold">{voucher.discount_master?.discount_name || 'N/A'}</div>
                    <div className="text-[10px] text-gray-400 uppercase tracking-tighter">ID: {voucher.discount_master_id}</div>
                  </td>
                  <td className="px-4 py-3 text-center">
                    {voucher.discount_master ? (
                      <span className="bg-blue-100 text-blue-800 px-2 py-1 rounded-full text-xs font-bold">
                        {voucher.discount_master.discount_type === 'percentage' 
                          ? `${voucher.discount_master.discount_value}%`
                          : `₹${voucher.discount_master.discount_value}`}
                      </span>
                    ) : '-'}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {voucher.is_redeemed ? (
                      <span className="inline-flex items-center gap-1 bg-green-100 text-green-800 px-2 py-1 rounded-full text-xs font-bold">
                        <CheckCircle className="w-3 h-3" />
                        Redeemed
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 bg-amber-100 text-amber-800 px-2 py-1 rounded-full text-xs font-bold">
                        <Clock className="w-3 h-3" />
                        Available
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {voucher.redeemed_in_invoice ? (
                      <div className="flex items-center justify-center gap-1 text-blue-600 font-bold hover:underline cursor-pointer">
                        <LinkIcon className="w-3 h-3" />
                        {voucher.redeemed_in_invoice.invoice_number}
                      </div>
                    ) : (
                      <span className="text-gray-300">-</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {voucher.expiry_date ? (
                      <span className={`text-xs font-medium ${
                        new Date(voucher.expiry_date) < new Date() ? 'text-red-600 font-bold' : 'text-gray-600'
                      }`}>
                        {new Date(voucher.expiry_date).toLocaleDateString()}
                      </span>
                    ) : (
                      <span className="text-gray-400">Never</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
