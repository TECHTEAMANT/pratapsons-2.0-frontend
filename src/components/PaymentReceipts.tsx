import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { paymentsApi, rpcApi, salesApi } from '../lib/api';
import { DollarSign, Receipt, X, Plus, Trash2, Search, Check, ChevronRight, Printer, Wrench } from 'lucide-react';
import PaymentReceiptPrint from './PaymentReceiptPrint';

interface PaymentReceiptItem {
  id: string;
  invoice_id: string;
  invoice_number: string;
  amount_paid: number;
}

interface PaymentReceipt {
  id: string;
  receipt_number: string;
  receipt_date: string;
  customer_mobile: string;
  customer_name: string;
  amount_received: number;
  payment_mode: string; // Keep for backward compat or display first mode
  payment_details: { mode: string; amount: number; reference: string | null }[] | null;
  reference_number: string | null;
  notes: string | null;
  created_at: string;
  items?: PaymentReceiptItem[];
}

interface Invoice {
  id: string;
  invoice_number: string;
  invoice_date: string;
  customer_mobile: string;
  customer_name: string;
  net_payable: number;
  amount_paid: number;
  amount_pending: number;
  payment_status: string;
}

interface Customer {
  id: string;
  name: string;
  mobile: string;
  gstin: string | null;
  pending_count: number;
  total_pending: number;
  invoice_numbers?: string[];
}

interface PaymentModeRow {
  mode: string;
  amount: number;
  reference: string;
}

export default function PaymentReceipts() {
  const [receipts, setReceipts] = useState<PaymentReceipt[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerInvoices, setCustomerInvoices] = useState<Invoice[]>([]);
  const [invoicePayments, setInvoicePayments] = useState<Record<string, number>>({});
  const [paymentModes, setPaymentModes] = useState<PaymentModeRow[]>([
    { mode: 'Cash', amount: 0, reference: '' }
  ]);
  const [printReceiptId, setPrintReceiptId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    receipt_date: new Date().toISOString().split('T')[0],
    notes: '',
  });

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (showCreateModal && searchQuery && searchQuery.length >= 3) {
      const timer = setTimeout(() => {
        searchCustomersOnServer(searchQuery);
      }, 600);
      return () => clearTimeout(timer);
    }
  }, [searchQuery, showCreateModal]);

  const searchCustomersOnServer = async (query: string) => {
    setIsSearching(true);
    try {
      const res = await salesApi.getInvoices({ 
        search: query, 
        status: 'pending,partial',
        limit: 100 
      });
      if (res.success && res.data) {
        processInvoicesIntoCustomers(res.data);
      }
    } catch (e) {
      console.error('Search error:', e);
    } finally {
      setIsSearching(false);
    }
  };

  const processInvoicesIntoCustomers = (invoices: any[]) => {
    const customerMap = new Map<string, Customer & { invoice_numbers: string[] }>();
    invoices.forEach((inv: any) => {
      const name = inv.customer?.name || inv.customer_name || 'Walk-in Customer';
      const mobile = inv.customer?.mobile || inv.customer_mobile || 'Unknown';
      const key = `${name}-${mobile}`;
      
      if (!customerMap.has(key)) {
        customerMap.set(key, {
          id: key,
          name: name,
          mobile: mobile,
          gstin: inv.customer?.gstin || inv.customer_gstin || null,
          pending_count: 0,
          total_pending: 0,
          invoice_numbers: []
        });
      }
      const c = customerMap.get(key)!;
      c.pending_count++;
      c.total_pending += Number(inv.amount_pending) || 0;
      if (inv.invoice_number) c.invoice_numbers.push(inv.invoice_number.toLowerCase());
    });
    setCustomers(Array.from(customerMap.values()));
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const { data: receiptsData, error: receiptsError } = await supabase
        .from('payment_receipts')
        .select(`
          *,
          items:payment_receipt_items(
            id,
            invoice_id,
            amount_paid,
            invoice:sales_invoices(invoice_number)
          )
        `)
        .order('created_at', { ascending: false });

      if (receiptsError) throw receiptsError;

      // Map items correctly
      const formattedReceipts = (receiptsData || []).map((r: any) => ({
        ...r,
        items: (r.items || []).map((it: any) => ({
          id: it.id,
          invoice_id: it.invoice_id,
          amount_paid: it.amount_paid,
          invoice_number: it.invoice?.invoice_number || 'Unknown'
        }))
      }));

      setReceipts(formattedReceipts);

      // Fetch pending/partial invoices using the backend API for better performance and limits
      const invoicesRes = await salesApi.getInvoices({ 
        status: 'pending,partial',
        limit: 500 // Get some most recent ones for initial display
      });

      if (!invoicesRes.success) throw new Error(invoicesRes.message || 'Failed to fetch invoices');
      
      processInvoicesIntoCustomers(invoicesRes.data || []);
    } catch (err: any) {
      console.error('Error loading data:', err);
      setError(err.message || 'Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  const loadCustomerInvoices = async (customer: Customer) => {
    setLoading(true);
    try {
      // Fetch only invoices for THIS specific mobile number from the backend
      const res = await salesApi.getInvoices({ 
        search: customer.mobile, 
        status: 'pending,partial',
        limit: 100 // Should be plenty for one customer
      });

      if (!res.success) throw new Error(res.message || 'Failed to fetch customer invoices');
      
      const invoices = res.data || [];
      
      // Filter locally just to double check it matches our customer (optional but safer)
      const filtered = invoices.filter((inv: any) => {
        const mobile = inv.customer?.mobile || inv.customer_mobile;
        return mobile === customer.mobile;
      });

      setCustomerInvoices(filtered);
      
      // Initialize payments
      const initialPayments: Record<string, number> = {};
      filtered.forEach((inv: any) => {
        initialPayments[inv.id] = 0;
      });
      setInvoicePayments(initialPayments);
    } catch (err: any) {
      setError(err.message || 'Failed to load invoices');
    } finally {
      setLoading(false);
    }
  };

  const generateReceiptNumber = async () => {
    try {
      const res = await rpcApi.call('generate_payment_receipt_number');
      if (res.success && res.data) {
        return res.data;
      }
      // Fallback
      const { count } = await supabase
        .from('payment_receipts')
        .select('*', { count: 'exact', head: true });
      return `RCP${new Date().getFullYear()}${String((count || 0) + 1).padStart(6, '0')}`;
    } catch (e) {
      console.error('Error generating receipt number:', e);
      return `RCP${new Date().getFullYear()}${Date.now().toString().slice(-6)}`;
    }
  };

  const createReceipt = async () => {
    const totalInvoicePayment = Object.values(invoicePayments).reduce((sum, val) => Number(sum) + Number(val), 0);
    const totalPaymentModes = paymentModes.reduce((sum, row) => Number(sum) + Number(row.amount), 0);

    if (totalInvoicePayment <= 0) {
      setError('Total payment amount must be greater than 0');
      return;
    }

    if (Math.abs(totalInvoicePayment - totalPaymentModes) > 0.01) {
      setError(`Payment Breakdown (₹${totalPaymentModes.toFixed(2)}) must equal Total Allocation (₹${totalInvoicePayment.toFixed(2)})`);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const receiptNumber = await generateReceiptNumber();
      const { data: userData } = await supabase.auth.getUser();
      const { data: userRecord } = await supabase
        .from('users')
        .select('id')
        .eq('auth_user_id', userData?.user?.id)
        .maybeSingle();

      // Remove the duplicate below
      // const receiptNumber = await generateReceiptNumber();

      // 1. Create the head receipt
      const receiptData = {
        receipt_number: receiptNumber,
        receipt_date: formData.receipt_date,
        customer_mobile: selectedCustomer?.mobile,
        customer_name: selectedCustomer?.name,
        customer_gstin: selectedCustomer?.gstin || null,
        amount_received: totalInvoicePayment,
        payment_mode: paymentModes[0].mode, // Principal mode
        payment_details: paymentModes,
        reference_number: paymentModes[0].reference || null,
        notes: formData.notes || null,
        created_by: userRecord?.id || null,
      };

      // 2. Prepare receipt items
      const receiptItems = Object.entries(invoicePayments)
        .filter(([_, amount]) => amount > 0)
        .map(([invoiceId, amount]) => ({
          invoice_id: invoiceId,
          amount_paid: amount
        }));

      const payload = {
        ...receiptData,
        items: receiptItems
      };

      await paymentsApi.create(payload);
      // If error, it would throw above
      
      setSuccess(`Receipt ${receiptNumber} created successfully!`);
      setShowCreateModal(false);
      resetForm();
      await loadData();

      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      console.error('Error creating receipt:', err);
      setError(err.message || 'Failed to create receipt');
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setSelectedCustomer(null);
    setCustomerInvoices([]);
    setInvoicePayments({});
    setPaymentModes([{ mode: 'Cash', amount: 0, reference: '' }]);
    setFormData({
      receipt_date: new Date().toISOString().split('T')[0],
      notes: '',
    });
    setError('');
  };

  const deleteReceipt = async (receiptId: string) => {
    if (!confirm('Are you sure you want to delete this receipt? This will update the invoice payment statuses.')) {
      return;
    }

    setLoading(true);
    setError('');

    try {
      // IMPORTANT: Use backend API (not Supabase direct) so invoice amount_paid/amount_pending
      // are properly reversed. Supabase direct delete skips all the balance-correction logic.
      await paymentsApi.delete(receiptId);

      setSuccess('Receipt deleted successfully!');
      await loadData();

      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      console.error('Error deleting receipt:', err);
      setError(err.message || 'Failed to delete receipt');
    } finally {
      setLoading(false);
    }
  };

  const handleRepairBalances = async () => {
    if (!confirm('This will audit and correct all invoice pending balances based on actual receipts. Continue?')) return;
    setLoading(true);
    try {
      const res = await paymentsApi.repairBalances();
      if (res.success) {
        setSuccess(`Repaired ${res.data.repaired} invoices! Check console for details.`);
        console.log('Repair details:', res.data.details);
        await loadData();
      }
    } catch (err: any) {
      setError(err.message || 'Repair failed');
    } finally {
      setLoading(false);
    }
  };

  // No longer needed client side filtering as we perform server-side searching for better accuracy
  const filteredCustomers = customers;

  const totalAllocated = Object.values(invoicePayments).reduce((sum, val) => Number(sum) + Number(val), 0);
  const totalPaidInModes = paymentModes.reduce((sum, row) => Number(sum) + Number(row.amount), 0);

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center">
          <Receipt className="w-8 h-8 text-blue-600 mr-3" />
          <div>
            <h2 className="text-3xl font-bold text-gray-800">Payment Receipts</h2>
            <p className="text-sm text-gray-600">Record and manage payment receipts</p>
          </div>
        </div>
        <div className="flex gap-4">
          <button
            onClick={handleRepairBalances}
            className="px-4 py-2 bg-amber-50 text-amber-700 border-2 border-amber-200 rounded-lg hover:bg-amber-100 flex items-center shadow-sm font-bold text-sm"
            title="Repair all invoice balances"
          >
            <Wrench className="w-4 h-4 mr-2" />
            Repair Balances
          </button>
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-6 py-2 bg-gradient-to-r from-blue-600 to-cyan-600 text-white rounded-lg hover:from-blue-700 hover:to-cyan-700 flex items-center shadow-md"
          >
            <Plus className="w-5 h-5 mr-2" />
            New Multi-Payment Receipt
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-gradient-to-r from-red-50 to-red-100 border-2 border-red-300 text-red-700 p-3 rounded-lg mb-4">
          {error}
        </div>
      )}

      {success && (
        <div className="bg-gradient-to-r from-green-50 to-green-100 border-2 border-green-300 text-green-700 p-3 rounded-lg mb-4">
          {success}
        </div>
      )}

      {loading && !showCreateModal && (
        <div className="text-center py-12">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
          <p className="mt-4 text-gray-600">Loading receipts...</p>
        </div>
      )}

      {!loading && receipts.length === 0 && (
        <div className="bg-white rounded-lg shadow-md p-12 text-center">
          <Receipt className="w-16 h-16 mx-auto mb-4 text-gray-300" />
          <p className="text-lg text-gray-600">No payment receipts yet</p>
          <p className="text-sm text-gray-500">Click "New Receipt" to record a payment</p>
        </div>
      )}

      {!loading && receipts.length > 0 && (
        <div className="bg-white rounded-lg shadow-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-100">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Receipt No.</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Date</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Customer</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Mobile</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Invoices Paid</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Total Amount</th>
                  <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Payment Breakdown</th>
                  <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {receipts.map((receipt) => (
                  <tr key={receipt.id} className="hover:bg-blue-50">
                    <td className="px-4 py-3 font-semibold text-blue-600">{receipt.receipt_number}</td>
                    <td className="px-4 py-3 text-sm">{new Date(receipt.receipt_date).toLocaleDateString()}</td>
                    <td className="px-4 py-3 text-sm font-semibold">{receipt.customer_name}</td>
                    <td className="px-4 py-3 text-sm">{receipt.customer_mobile}</td>
                    <td className="px-4 py-3 text-xs">
                      <div className="max-w-xs space-y-1">
                        {receipt.items?.map((item, idx) => (
                          <div key={idx} className="flex justify-between border-b last:border-0 pb-1">
                            <span className="font-medium">{item.invoice_number}:</span>
                            <span className="text-emerald-700 font-bold ml-2">₹{item.amount_paid.toLocaleString('en-IN')}</span>
                          </div>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-green-600">
                      ₹{receipt.amount_received.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <div className="flex flex-wrap justify-center gap-1">
                        {receipt.payment_details ? (
                          receipt.payment_details.map((pd, idx) => (
                            <span key={idx} className="bg-blue-100 text-blue-800 px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap">
                              {pd.mode}: ₹{pd.amount}
                            </span>
                          ))
                        ) : (
                          <span className="bg-gray-100 text-gray-600 px-2 py-1 rounded text-xs font-semibold">
                            {receipt.payment_mode}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          onClick={() => setPrintReceiptId(receipt.id)}
                          className="text-blue-600 hover:text-blue-800 p-1"
                          title="Print receipt"
                        >
                          <Printer className="w-5 h-5" />
                        </button>
                        <button
                          onClick={() => deleteReceipt(receipt.id)}
                          className="text-red-600 hover:text-red-800 p-1"
                          title="Delete receipt"
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showCreateModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-5xl w-full max-h-[90vh] overflow-hidden flex flex-col">
            <div className="bg-gradient-to-r from-blue-600 to-cyan-600 p-6 flex items-center justify-between">
              <h3 className="text-2xl font-bold text-white">
                {selectedCustomer ? `Receive Payment: ${selectedCustomer.name}` : 'Select Customer for Payment'}
              </h3>
              <button
                onClick={() => {
                  setShowCreateModal(false);
                  resetForm();
                }}
                className="p-2 hover:bg-white/20 rounded-lg transition text-white"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              {!selectedCustomer ? (
                <>
                  <div className="mb-4">
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Search Customer
                    </label>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search by name, mobile, or invoice number (INV...)"
                        className="w-full pl-10 pr-12 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                      {isSearching && (
                        <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
                          <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-600"></div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="max-h-96 overflow-y-auto border-2 border-gray-200 rounded-lg">
                    <table className="w-full">
                      <thead className="bg-gray-100 sticky top-0">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Customer</th>
                          <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Mobile</th>
                          <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Pending Invoices</th>
                          <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Total Pending</th>
                          <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200">
                        {filteredCustomers.map((customer) => (
                          <tr key={customer.id} className="hover:bg-blue-50">
                            <td className="px-4 py-3 font-semibold text-sm">{customer.name}</td>
                            <td className="px-4 py-3 text-sm">{customer.mobile}</td>
                            <td className="px-4 py-3 text-center">
                              <span className="bg-red-100 text-red-800 px-2 py-1 rounded-full text-xs font-bold">
                                {customer.pending_count}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-red-600">
                              ₹{customer.total_pending.toLocaleString('en-IN')}
                            </td>
                            <td className="px-4 py-3 text-center">
                              <button
                                onClick={() => {
                                  setSelectedCustomer(customer);
                                  loadCustomerInvoices(customer);
                                }}
                                className="px-4 py-1 bg-blue-600 text-white rounded hover:bg-blue-700 text-sm flex items-center mx-auto"
                              >
                                Select <ChevronRight className="w-4 h-4 ml-1" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                  {/* Left Side: Invoice Allocation */}
                  <div className="space-y-6">
                    <div>
                      <h4 className="flex items-center text-lg font-bold text-gray-800 mb-4 border-b pb-2">
                        <Receipt className="w-5 h-5 mr-2 text-blue-600" />
                        1. Allocate to Invoices
                      </h4>
                      <div className="space-y-4 max-h-[50vh] overflow-y-auto pr-2">
                        {customerInvoices.map((inv) => (
                          <div key={inv.id} className={`p-4 rounded-xl border-2 transition-all ${invoicePayments[inv.id] > 0 ? 'border-blue-500 bg-blue-50 shadow-md' : 'border-gray-200 bg-white'}`}>
                            <div className="flex justify-between items-start mb-3">
                              <div>
                                <p className="font-bold text-gray-800">{inv.invoice_number}</p>
                                <p className="text-xs text-gray-500">{new Date(inv.invoice_date).toLocaleDateString()}</p>
                              </div>
                              <div className="text-right">
                                <p className="text-[10px] uppercase font-bold text-gray-400">Pending</p>
                                <p className="font-black text-red-600">₹{Number(inv.amount_pending).toLocaleString('en-IN')}</p>
                              </div>
                            </div>
                            <div className="flex gap-2">
                              <input
                                type="number"
                                value={invoicePayments[inv.id] !== undefined ? invoicePayments[inv.id] : ''}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  setInvoicePayments({ ...invoicePayments, [inv.id]: Math.min(val, Number(inv.amount_pending)) });
                                }}
                                placeholder="Amount to pay"
                                className="flex-1 px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-bold"
                              />
                              <button
                                onClick={() => setInvoicePayments({ ...invoicePayments, [inv.id]: Number(inv.amount_pending) })}
                                className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-xs font-bold transition"
                              >
                                Full Pay
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="bg-blue-600 text-white p-4 rounded-xl shadow-lg flex justify-between items-center">
                      <span className="font-bold text-lg uppercase tracking-wider">Total Allocation:</span>
                      <span className="text-3xl font-black">₹{totalAllocated.toLocaleString('en-IN')}</span>
                    </div>
                  </div>

                  {/* Right Side: Payment Details */}
                  <div className="space-y-6">
                    <div>
                      <h4 className="flex items-center text-lg font-bold text-gray-800 mb-4 border-b pb-2">
                        <DollarSign className="w-5 h-5 mr-2 text-emerald-600" />
                        2. Payment Breakdown
                      </h4>
                      
                      <div className="mb-4">
                        <label className="block text-sm font-medium text-gray-700 mb-2">Receipt Date</label>
                        <input
                          type="date"
                          value={formData.receipt_date}
                          onChange={(e) => setFormData({ ...formData, receipt_date: e.target.value })}
                          className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-bold"
                        />
                      </div>

                      <div className="space-y-3">
                        {paymentModes.map((row, idx) => (
                          <div key={idx} className="p-4 bg-gray-50 rounded-xl border-2 border-gray-200 space-y-3">
                            <div className="flex justify-between items-center">
                              <span className="text-xs font-bold text-gray-500 uppercase tracking-widest">Mode {idx + 1}</span>
                              {paymentModes.length > 1 && (
                                <button
                                  onClick={() => setPaymentModes(paymentModes.filter((_, i) => i !== idx))}
                                  className="text-red-500 hover:text-red-700"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                              <select
                                value={row.mode}
                                onChange={(e) => {
                                  const newModes = [...paymentModes];
                                  newModes[idx].mode = e.target.value;
                                  setPaymentModes(newModes);
                                }}
                                className="px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-bold"
                              >
                                <option value="Cash">Cash</option>
                                <option value="Card">Card</option>
                                <option value="UPI">UPI</option>
                                <option value="Cheque">Cheque</option>
                                <option value="Bank Transfer">Bank Transfer</option>
                                <option value="Exchange">Exchange</option>
                                <option value="CN">Credit Note</option>
                              </select>
                              <input
                                type="number"
                                value={row.amount || ''}
                                onChange={(e) => {
                                  const newModes = [...paymentModes];
                                  newModes[idx].amount = parseFloat(e.target.value) || 0;
                                  setPaymentModes(newModes);
                                }}
                                placeholder="Amount"
                                className="px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-bold text-emerald-600"
                              />
                            </div>
                            <input
                              type="text"
                              value={row.reference}
                              onChange={(e) => {
                                const newModes = [...paymentModes];
                                newModes[idx].reference = e.target.value;
                                setPaymentModes(newModes);
                              }}
                              placeholder="Reference / Auth Code"
                              className="w-full px-3 py-2 border-2 border-gray-200 rounded-lg text-sm bg-white"
                            />
                          </div>
                        ))}
                        <button
                          onClick={() => setPaymentModes([...paymentModes, { mode: 'Cash', amount: 0, reference: '' }])}
                          className="w-full py-2 border-2 border-dashed border-gray-300 text-gray-500 rounded-xl hover:border-blue-500 hover:text-blue-500 transition flex items-center justify-center font-bold text-sm"
                        >
                          <Plus className="w-4 h-4 mr-2" /> Add Another Payment Mode
                        </button>
                      </div>
                    </div>

                    <div className={`p-4 rounded-xl flex justify-between items-center ${Math.abs(totalAllocated - totalPaidInModes) < 0.01 ? 'bg-emerald-600 shadow-emerald-200' : 'bg-red-600 shadow-red-200'} text-white shadow-lg transition-all`}>
                      <span className="font-bold text-lg uppercase tracking-wider">Breakdown Total:</span>
                      <span className="text-3xl font-black">₹{totalPaidInModes.toLocaleString('en-IN')}</span>
                    </div>

                    {Math.abs(totalAllocated - totalPaidInModes) > 0.01 && (
                      <p className="text-center text-red-600 font-bold animate-pulse text-sm">
                        * Breakdown total must match allocation! (Difference: ₹{(totalAllocated - totalPaidInModes).toFixed(2)})
                      </p>
                    )}

                    <div className="mt-8 pt-4 border-t">
                      <label className="block text-sm font-medium text-gray-700 mb-2">Notes</label>
                      <textarea
                        value={formData.notes}
                        onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                        rows={2}
                        placeholder="Internal notes or comments..."
                        className="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div className="flex gap-4">
                      <button
                        onClick={() => setSelectedCustomer(null)}
                        className="flex-1 py-3 border-2 border-gray-300 text-gray-600 rounded-xl font-bold hover:bg-gray-50"
                      >
                        Back to Search
                      </button>
                      <button
                        onClick={createReceipt}
                        disabled={loading || Math.abs(totalAllocated - totalPaidInModes) > 0.01 || totalAllocated === 0}
                        className="flex-[2] py-3 bg-gradient-to-r from-blue-600 to-cyan-600 text-white rounded-xl font-black text-lg shadow-xl hover:shadow-2xl disabled:opacity-50 disabled:shadow-none flex items-center justify-center tracking-widest uppercase"
                      >
                        {loading ? 'Processing...' : (
                          <>
                            <Check className="w-6 h-6 mr-2" /> Complete Receipt
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {printReceiptId && (
        <PaymentReceiptPrint
          receiptId={printReceiptId}
          onClose={() => setPrintReceiptId(null)}
        />
      )}
    </div>
  );
}
