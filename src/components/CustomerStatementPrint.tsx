import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { customersApi } from '../lib/api';
import { X, Printer, User } from 'lucide-react';
import { formatLoyaltyCardNumber } from '../utils/loyalty';

interface CustomerStatementPrintProps {
  mobile: string;
  onClose: () => void;
}

export default function CustomerStatementPrint({ mobile, onClose }: CustomerStatementPrintProps) {
  const [loading, setLoading] = useState(true);
  const [customer, setCustomer] = useState<any>(null);
  const [wallet, setWallet] = useState<any>(null);
  const [invoices, setInvoices] = useState<any[]>([]);

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        const [custRes, walletRes, invRes] = await Promise.all([
          customersApi.findByMobile(mobile),
          customersApi.getWallet(mobile),
          customersApi.getPurchaseHistory(mobile),
        ]);
        if (custRes.success) setCustomer(custRes.data);
        if (walletRes.success) setWallet(walletRes.data);
        if (invRes.success && Array.isArray(invRes.data)) setInvoices(invRes.data);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [mobile]);

  const handlePrint = () => window.print();

  return createPortal(
    <div className="fixed inset-0 bg-black/70 flex items-start justify-center z-[9999] p-4 pt-10 overflow-auto print:static print:block print:p-0 print:bg-white">
      <div className="relative print:static flex flex-col gap-4 print:gap-0 items-center w-full">
        <div className="bg-slate-900 p-2 flex justify-between items-center print:hidden rounded-t-lg shadow-lg w-full max-w-[900px]">
          <div className="flex items-center gap-2">
            <User className="w-4 h-4 text-white" />
            <h3 className="text-xs font-bold text-white uppercase tracking-widest">Customer Statement</h3>
          </div>
          <div className="flex gap-2">
            <button
              onClick={handlePrint}
              className="px-3 py-1 bg-white text-slate-900 rounded hover:bg-gray-100 flex items-center shadow-sm font-bold text-[10px] uppercase transition-all"
            >
              <Printer className="w-3 h-3 mr-1.5" />
              Print
            </button>
            <button onClick={onClose} className="text-white hover:text-red-300 transition p-1 bg-white/10 rounded">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="bg-white shadow-2xl print:shadow-none w-full max-w-[900px] p-6 print:p-0 printable-page">
          {loading ? (
            <div className="p-10 flex items-center justify-center">
              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-slate-700"></div>
            </div>
          ) : (
            <div className="text-black">
              <div className="flex justify-between items-start gap-4 border-b pb-3">
                <div>
                  <div className="text-lg font-black">Customer Statement</div>
                  <div className="text-xs text-gray-600">Generated: {new Date().toLocaleString('en-IN')}</div>
                </div>
                <div className="text-right text-xs">
                  <div className="font-bold">{customer?.name || '-'}</div>
                  <div>{customer?.mobile || mobile}</div>
                  <div className="font-mono">{formatLoyaltyCardNumber(customer?.card_no || '')}</div>
                  {customer?.gstin && <div>GSTIN: {customer.gstin}</div>}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
                <div className="border rounded p-3">
                  <div className="text-[10px] uppercase text-gray-500 font-bold">Loyalty Balance</div>
                  <div className="text-xl font-black text-orange-700">
                    {Number(customer?.loyalty_points_balance || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="border rounded p-3">
                  <div className="text-[10px] uppercase text-gray-500 font-bold">Total Purchases</div>
                  <div className="text-xl font-black text-emerald-700">
                    ₹{Number(customer?.total_purchases || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="border rounded p-3">
                  <div className="text-[10px] uppercase text-gray-500 font-bold">Wallet Balance</div>
                  <div className="text-xl font-black text-blue-700">
                    ₹{Number(wallet?.totalBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>
              </div>

              <div className="mt-5">
                <div className="text-sm font-black mb-2">Wallet Details</div>
                <div className="border rounded overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-gray-100">
                      <tr>
                        <th className="text-left px-3 py-2 font-bold">Type</th>
                        <th className="text-left px-3 py-2 font-bold">Reference</th>
                        <th className="text-right px-3 py-2 font-bold">Remaining</th>
                        <th className="text-left px-3 py-2 font-bold">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {(wallet?.coupons || []).map((c: any) => (
                        <tr key={`c-${c.id}`}>
                          <td className="px-3 py-2">Credit Coupon</td>
                          <td className="px-3 py-2 font-mono">{c.coupon_no}</td>
                          <td className="px-3 py-2 text-right font-bold">₹{Number(c.amount || 0).toFixed(2)}</td>
                          <td className="px-3 py-2">{c.created_at ? new Date(c.created_at).toLocaleDateString('en-IN') : '-'}</td>
                        </tr>
                      ))}
                      {(wallet?.advances || []).map((a: any) => (
                        <tr key={`a-${a.id}`}>
                          <td className="px-3 py-2">Order Advance</td>
                          <td className="px-3 py-2 font-mono">{a.receipt_number}</td>
                          <td className="px-3 py-2 text-right font-bold">₹{Number(a.amount || 0).toFixed(2)}</td>
                          <td className="px-3 py-2">{a.created_at ? new Date(a.created_at).toLocaleDateString('en-IN') : '-'}</td>
                        </tr>
                      ))}
                      {(wallet?.coupons || []).length === 0 && (wallet?.advances || []).length === 0 && (
                        <tr>
                          <td className="px-3 py-3 text-gray-500" colSpan={4}>No wallet balance available.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="mt-5">
                <div className="text-sm font-black mb-2">Last 50 Invoices</div>
                <div className="border rounded overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-gray-100">
                      <tr>
                        <th className="text-left px-3 py-2 font-bold">Invoice No</th>
                        <th className="text-left px-3 py-2 font-bold">Date</th>
                        <th className="text-right px-3 py-2 font-bold">Net</th>
                        <th className="text-left px-3 py-2 font-bold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {invoices.map((inv: any) => (
                        <tr key={inv.id}>
                          <td className="px-3 py-2 font-mono">{inv.invoice_number}</td>
                          <td className="px-3 py-2">{inv.invoice_date ? new Date(inv.invoice_date).toLocaleDateString('en-IN') : '-'}</td>
                          <td className="px-3 py-2 text-right font-bold">₹{Number(inv.net_payable || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          <td className="px-3 py-2">{inv.payment_status || '-'}</td>
                        </tr>
                      ))}
                      {invoices.length === 0 && (
                        <tr>
                          <td className="px-3 py-3 text-gray-500" colSpan={4}>No invoices found.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

