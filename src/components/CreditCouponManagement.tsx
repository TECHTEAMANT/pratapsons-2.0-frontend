import React, { useState, useEffect } from 'react';
import { creditCouponsApi } from '../lib/api';
import { Ticket, Search, CheckCircle, Clock, Link as LinkIcon, RefreshCw, DollarSign /*, Printer */ } from 'lucide-react';
import { Button } from './ui/button';
// // import CreditCouponPDF from './CreditCouponPDF';

interface CreditCoupon {
  id: string;
  coupon_no: string;
  amount: number;
  customer_mobile: string;
  customer?: {
    name: string;
  };
  original_return?: {
    invoice_number: string;
    return_number: string;
  };
  status: 'active' | 'redeemed' | 'cancelled';
  original_sales_return_id?: string;
  redeemed_invoice_id?: string;
  redeemed_at?: string;
  created_at: string;
}

export default function CreditCouponManagement() {
  const [coupons, setCoupons] = useState<CreditCoupon[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  // The following state variables are commented out as their related functionality (CreditCouponPDF) is not in use.
  // const [selectedCouponNo, setSelectedCouponNo] = useState<string | null>(null);
  // const [showCouponPrint, setShowCouponPrint] = useState(false);
  // const [generatedCouponNo, setGeneratedCouponNo] = useState<string | null>(null);

  const loadCoupons = async () => {
    setLoading(true);
    setError('');
    try {
      const params: any = {};
      if (searchQuery) params.search = searchQuery;
      if (statusFilter !== 'all') params.status = statusFilter;

      const res = await creditCouponsApi.list(params);
      if (!res.success) throw new Error(res.message || 'Failed to load coupons');
      setCoupons(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCoupons();
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    loadCoupons();
  };

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center">
          <div className="p-3 bg-blue-100 rounded-xl mr-4 text-blue-600">
            <DollarSign className="w-8 h-8" />
          </div>
          <div>
            <h3 className="text-3xl font-black text-gray-900 tracking-tight">Credit Coupons</h3>
            <p className="text-sm text-gray-500 font-medium">Manage and track customer credit for returns</p>
          </div>
        </div>
        <Button
          onClick={loadCoupons}
          variant="outline"
          className="rounded-xl border-2"
          disabled={loading}
        >
          <RefreshCw className={`w-5 h-5 mr-2 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      <div className="bg-white p-5 rounded-2xl shadow-sm border-2 border-gray-100 flex flex-wrap gap-4 items-end">
        <form onSubmit={handleSearch} className="flex-1 min-w-[300px]">
          <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1 ml-1">Search Coupon / Mobile</label>
          <div className="relative">
            <Search className="absolute left-4 top-3 w-5 h-5 text-gray-400" />
            <input
              type="text"
              placeholder="Search by coupon, mobile, customer, or invoice no..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value.toUpperCase())}
              className="w-full pl-12 pr-4 py-3 bg-gray-50 border-2 border-transparent focus:border-blue-500 focus:bg-white rounded-xl outline-none transition-all font-mono"
            />
          </div>
        </form>

        <div className="w-48">
          <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1 ml-1">Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-4 py-3 bg-gray-50 border-2 border-transparent focus:border-blue-500 focus:bg-white rounded-xl outline-none"
          >
            <option value="all">All Coupons</option>
            <option value="active">Active</option>
            <option value="redeemed">Redeemed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        <Button
          onClick={loadCoupons}
          className="px-8 py-6 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-lg shadow-blue-200"
        >
          Apply Filters
        </Button>
      </div>

      {error && (
        <div className="bg-red-50 border-2 border-red-200 text-red-700 p-4 rounded-xl flex items-center gap-3">
          <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center py-24 gap-4">
          <div className="relative">
             <div className="w-16 h-16 border-4 border-blue-100 border-t-blue-600 rounded-full animate-spin"></div>
             <DollarSign className="absolute inset-0 m-auto w-6 h-6 text-blue-600" />
          </div>
          <p className="text-gray-400 font-bold animate-pulse">Loading Coupons...</p>
        </div>
      ) : coupons.length === 0 ? (
        <div className="bg-white rounded-3xl p-20 text-center border-4 border-dashed border-gray-50">
          <div className="w-24 h-24 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-6">
            <Ticket className="w-12 h-12 text-gray-200" />
          </div>
          <p className="text-xl font-bold text-gray-800">No coupons found</p>
          <p className="text-gray-400">Try adjusting your filters or search query</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-xl overflow-hidden border-2 border-gray-50">
          <table className="w-full">
            <thead className="bg-gray-50 border-b-2 border-gray-100">
              <tr>
                <th className="px-6 py-4 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Coupon Number</th>
                <th className="px-6 py-4 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Amount</th>
                <th className="px-6 py-4 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Customer Details</th>
                <th className="px-6 py-4 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Invoice #</th>
                <th className="px-6 py-4 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Status</th>
                <th className="px-6 py-4 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Date Created</th>
                <th className="px-6 py-4 text-right text-[10px] font-black text-gray-400 uppercase tracking-widest">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {coupons.map((coupon) => (
                <tr key={coupon.id} className="hover:bg-blue-50/30 transition-colors">
                  <td className="px-6 py-5">
                    <span className="font-mono font-black text-blue-700 text-lg">{coupon.coupon_no}</span>
                  </td>
                  <td className="px-6 py-5">
                    <span className="px-3 py-1 bg-green-100 text-green-700 rounded-lg font-black text-lg">
                      ₹{Number(coupon.amount).toFixed(2)}
                    </span>
                  </td>
                  <td className="px-6 py-5">
                    <div className="font-black text-gray-900">{coupon.customer?.name || 'Unknown Customer'}</div>
                    <div className="text-sm font-mono text-gray-500">{coupon.customer_mobile}</div>
                    {coupon.original_sales_return_id && (
                      <div className="text-[10px] text-gray-400 flex items-center gap-1 mt-1">
                        <LinkIcon className="w-3 h-3" /> Produced by Return
                      </div>
                    )}
                  </td>
                  <td className="px-6 py-5">
                    {coupon.original_return?.invoice_number ? (
                      <div>
                        <span className="font-mono font-black text-orange-600 text-sm">{coupon.original_return.invoice_number}</span>
                        <div className="text-[10px] text-gray-400 font-semibold mt-0.5">{coupon.original_return.return_number}</div>
                      </div>
                    ) : (
                      <span className="text-gray-300 text-xs font-bold">—</span>
                    )}
                  </td>
                  <td className="px-6 py-5 text-center">
                    {coupon.status === 'active' ? (
                      <span className="inline-flex items-center gap-2 bg-blue-100 text-blue-700 px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-widest">
                        <Clock className="w-3 h-3" />
                        Active
                      </span>
                    ) : coupon.status === 'redeemed' ? (
                      <span className="inline-flex items-center gap-2 bg-emerald-100 text-emerald-700 px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-widest">
                        <CheckCircle className="w-3 h-3" />
                        Redeemed
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-2 bg-gray-100 text-gray-600 px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-widest">
                        Cancelled
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-5 text-center text-sm font-bold text-gray-500">
                    {new Date(coupon.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-6 py-5 text-right">
                    {/* Commented out as per request
                    <Button
                      onClick={() => setSelectedCouponNo(coupon.coupon_no)}
                      variant="ghost"
                      className="text-blue-600 hover:text-blue-700 hover:bg-blue-50 font-black rounded-lg"
                    >
                      <Printer className="w-4 h-4 mr-2" />
                      Print
                    </Button>
                    */}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Commented out as per request
      {selectedCouponNo && (
        <CreditCouponPDF
          couponNo={selectedCouponNo}
          onClose={() => setSelectedCouponNo(null)}
        />
      )}
      */}
    </div>
  );
}
