import { useState, useEffect } from 'react';
import { ShoppingCart, Printer, Search, Pencil, Filter } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from './ui/card';
import { Input } from './ui/input';
import { Button } from './ui/button';
import { useAuth } from '../contexts/AuthContext';
import { useInvoices } from '../hooks/useSalesHooks';
import SalesInvoiceLetterheadPDF from './SalesInvoiceLetterheadPDF';

interface SalesInvoicesProps {
  onEdit?: (id: string) => void;
}

interface Invoice {
  id: string;
  invoice_number: string;
  invoice_date: string;
  customer_name?: string;
  customer_mobile?: string;
  customer?: { name: string; mobile: string };
  total_mrp: number;
  total_discount: number;
  taxable_value: number;
  total_gst: number;
  net_payable: number;
  amount_paid?: number;
  amount_pending?: number;
  payment_status: string;
  created_by?: string;
  creator?: { name: string };
  salesman?: { salesman_code: string };
  voucher_discount?: number;
  special_discount?: number;
  loyalty_redemption_amount?: number;
  additional_charges_total?: number;
  coupon_amount?: number;
  items?: any[];
}

export default function SalesInvoices({ onEdit }: SalesInvoicesProps) {
  const { user } = useAuth();
  const roleName = (user?.role || (user as any)?.roles?.name || '').toLowerCase();
  const isAdminOrSubAdmin = roleName.includes('admin') || user?.permissions?.can_manage_users || false;
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Debounced search
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setCurrentPage(1);
    }, 500);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  const { data: qData, isLoading, isError, error, refetch } = useInvoices({
    search: debouncedSearch,
    page: currentPage,
    limit: pageSize
  });

  const invoices = (qData?.data || []) as Invoice[];
  const totalCount = qData?.pagination?.total || 0;
  const totalPages = qData?.pagination?.totalPages || 0;

  return (
    <div className="p-4 md:p-6 lg:p-8 w-full min-w-0 overflow-hidden space-y-6">
      <Card>
        <CardHeader className="border-b bg-gray-50/50 pb-4">
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-3">
              <div className="bg-blue-100 p-2 rounded-lg">
                <ShoppingCart className="w-6 h-6 text-blue-700" />
              </div>
              <div>
                <CardTitle className="text-xl font-bold text-gray-800">Sales Invoices</CardTitle>
                <p className="text-sm text-gray-500 mt-1">View and print your generated sales invoices</p>
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-6">
          <div className="flex items-center gap-4 mb-6">
            <div className="relative flex-1">
              <Search className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <Input
                placeholder="Search by Invoice #, Customer Name, or Mobile..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="pl-10 h-11 bg-gray-50 border-gray-200 focus:bg-white transition-colors text-sm rounded-xl"
              />
            </div>
            <Button
              variant="outline"
              className="h-11 px-6 rounded-xl border-gray-200 text-gray-600 hover:bg-gray-50 flex items-center gap-2"
              onClick={() => refetch()}
              disabled={isLoading}
            >
              <Filter className="w-4 h-4" />
              {isLoading ? 'Refreshing...' : 'Refresh'}
            </Button>
          </div>

          <div className="border border-gray-200 rounded-xl overflow-hidden bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-gray-500 bg-gray-50/80 uppercase font-semibold border-b border-gray-200">
                  <tr>
                    <th className="px-4 py-4">Invoice #</th>
                    <th className="px-3 py-4">Date</th>
                    <th className="px-4 py-4">Customer</th>
                    <th className="px-4 py-4">Total MRP</th>
                    <th className="px-4 py-4">Discount</th>
                    <th className="px-4 py-4">Net Amount</th>
                    <th className="px-4 py-4">Salesman</th>
                    <th className="px-4 py-4">Created By</th>
                    <th className="px-4 py-4 text-center">Payment</th>
                    <th className="px-4 py-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {isLoading ? (
                    <tr>
                      <td colSpan={10} className="px-6 py-8 text-center text-gray-500">
                        <div className="flex flex-col items-center justify-center">
                          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mb-2"></div>
                          Loading invoices...
                        </div>
                      </td>
                    </tr>
                  ) : isError ? (
                    <tr>
                      <td colSpan={10} className="px-6 py-8 text-center text-red-500 font-medium bg-red-50/50">
                        Error: {(error as Error).message || 'Failed to load invoices'}
                      </td>
                    </tr>
                  ) : invoices.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-6 py-12 text-center text-gray-400">
                        No invoices found matching your search.
                      </td>
                    </tr>
                  ) : (
                    invoices.map((inv: Invoice) => (
                      <tr key={inv.id} className="hover:bg-blue-50/40 transition-colors group">
                        <td className="px-4 py-4 font-medium text-blue-700">
                          {inv.invoice_number}
                        </td>
                        <td className="px-3 py-4 whitespace-nowrap text-gray-600">
                          {new Date(inv.invoice_date).toLocaleDateString('en-IN')}
                        </td>
                        <td className="px-4 py-4 min-w-[150px]">
                          <div className="font-medium text-gray-800 whitespace-normal line-clamp-2">
                            {inv.customer?.name || inv.customer_name || 'Walk-in Customer'}
                          </div>
                          {(inv.customer?.mobile || inv.customer_mobile) && (
                            <div className="text-xs text-gray-500">{inv.customer?.mobile || inv.customer_mobile}</div>
                          )}
                        </td>
                        <td className="px-4 py-4 text-gray-600 font-medium">
                          ₹{(() => {
                            const trueMrp = (inv.items || []).reduce((sum: number, item: any) => sum + ((Number(item.mrp) || Number(item.selling_price) || Number(item.price) || Number(item.rate) || 0) * (Number(item.quantity) || 1)), 0);
                            return (trueMrp || Number(inv.total_mrp || 0)).toLocaleString('en-IN', { maximumFractionDigits: 2 });
                          })()}
                        </td>
                        <td className="px-4 py-4 text-red-600 font-medium">
                           {(() => {
                             const items = inv.items || [];
                             const totalDiscItems = items.reduce((sum: number, item: any) => sum + (Number(item.discount || 0) * Number(item.quantity || 1)), 0);
                             
                             // ANCHOR (v1.7): Smart Reconciliation - Exclude coupons from discounts
                             const headerDiscounts = Number(inv.voucher_discount || 0) + Number(inv.special_discount || 0) + Number(inv.loyalty_redemption_amount || 0);
                             const displayDiscount = Math.max(totalDiscItems, headerDiscounts);
                             
                             return displayDiscount > 0 ? `₹${displayDiscount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : '₹0';
                           })()}
                         </td>
                         <td className="px-4 py-4 font-bold text-gray-800">
                             {(() => {
                               const items = inv.items || [];
                               const storedCharges = Number(inv.additional_charges_total || 0);
                               
                               // ANCHOR (v1.7): Smart Net Reconciliation - Include coupons in Net Value
                               const trueMrp = items.reduce((sum: number, item: any) => sum + ((Number(item.mrp) || Number(item.price) || Number(item.rate) || 0) * (Number(item.quantity) || 1)), 0);
                               const totalDiscItems = items.reduce((sum: number, item: any) => sum + (Number(item.discount || 0) * Number(item.quantity || 1)), 0);
                               const headerDiscounts = Number(inv.voucher_discount || 0) + Number(inv.special_discount || 0) + Number(inv.loyalty_redemption_amount || 0);

                               // Reconciliation: Prevent doubling
                               const finalTotalDisc = Math.max(totalDiscItems, headerDiscounts);
                               const finalNet = Math.max(0, Math.round(trueMrp - finalTotalDisc + storedCharges));

                               return `₹${finalNet.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
                             })()}
                         </td>
                         <td className="px-4 py-4 font-medium text-gray-600">
                           {(() => {
                            const itemSalesmen = inv.items?.map((item: any) => item.salesman?.salesman_code).filter(Boolean) || [];
                            const uniqueSalesmen = [...new Set(itemSalesmen)];
                            const primaryCode = inv.salesman?.salesman_code || (uniqueSalesmen.length > 0 ? uniqueSalesmen[0] : '-');
                            
                            if (uniqueSalesmen.length > 1) {
                              return (
                                <div className="flex flex-col">
                                  <span className="text-gray-900">{primaryCode}</span>
                                  <span className="text-[10px] text-blue-600 font-bold">MULTI (+{uniqueSalesmen.length - 1})</span>
                                </div>
                              );
                            }
                            return primaryCode;
                          })()}
                        </td>
                        <td className="px-4 py-4 text-gray-600 font-medium">
                          {inv.creator?.name || (inv.created_by ? `${inv.created_by.substring(0, 8)}` : 'System')}
                        </td>
                        <td className="px-4 py-4 text-center">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${
                            inv.payment_status === 'paid' ? 'bg-emerald-100 text-emerald-800' :
                            inv.payment_status === 'partial' ? 'bg-amber-100 text-amber-800' :
                            'bg-red-100 text-red-800'
                          }`}>
                            {inv.payment_status?.toUpperCase() || 'UNKNOWN'}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-blue-600 hover:bg-blue-100 hover:text-blue-800 rounded-lg h-8 px-2"
                              onClick={() => setSelectedInvoiceId(inv.id)}
                            >
                              <Printer className="w-3.5 h-3.5 mr-1" />
                              <span className="text-xs font-medium">Print</span>
                            </Button>
                            
                            {isAdminOrSubAdmin && onEdit && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-amber-600 hover:bg-amber-100 hover:text-amber-800 rounded-lg h-8 px-2"
                                onClick={() => onEdit(inv.id)}
                              >
                                <Pencil className="w-3.5 h-3.5 mr-1" />
                                <span className="text-xs font-medium">Edit</span>
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {!isLoading && totalCount > 0 && (
              <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 flex items-center justify-between">
                <div className="text-sm text-gray-500">
                  Showing <span className="font-medium">{(currentPage - 1) * pageSize + 1}</span> to{' '}
                  <span className="font-medium">{Math.min(currentPage * pageSize, totalCount)}</span> of{' '}
                  <span className="font-medium">{totalCount}</span> results
                </div>
                
                <div className="flex items-center gap-6">
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-gray-500 font-medium">Rows:</span>
                    <select
                      value={pageSize}
                      onChange={(e) => {
                        setPageSize(Number(e.target.value));
                        setCurrentPage(1);
                      }}
                      className="text-sm border border-gray-200 rounded-md bg-white px-2 py-1 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value={20}>20</option>
                      <option value={50}>50</option>
                      <option value={100}>100</option>
                      <option value={200}>200</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage(prev => prev - 1)}
                    className="disabled:opacity-50"
                  >
                    Previous
                  </Button>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                      let pageNum;
                      if (totalPages <= 5) pageNum = i + 1;
                      else if (currentPage <= 3) pageNum = i + 1;
                      else if (currentPage >= totalPages - 2) pageNum = totalPages - 4 + i;
                      else pageNum = currentPage - 2 + i;

                      return (
                        <Button
                          key={pageNum}
                          variant={currentPage === pageNum ? 'default' : 'outline'}
                          size="sm"
                          onClick={() => setCurrentPage(pageNum)}
                          className="w-8 h-8 p-0"
                        >
                          {pageNum}
                        </Button>
                      );
                    })}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentPage === totalPages}
                    onClick={() => setCurrentPage(prev => prev + 1)}
                    className="disabled:opacity-50"
                  >
                    Next
                  </Button>
                </div>
              </div>
            </div>
            )}
          </div>
        </CardContent>
      </Card>

      {selectedInvoiceId && (
        <SalesInvoiceLetterheadPDF
          invoiceId={selectedInvoiceId}
          onClose={() => setSelectedInvoiceId(null)}
        />
      )}
    </div>
  );
}
