import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../lib/supabase';
import { X, Printer } from 'lucide-react';

interface SalesOrderPDFProps {
  orderId: string;
  includeMRP?: boolean;
  onClose: () => void;
}

// Convert numbers to words (same as SalesInvoicePDF)
function amountToWords(amount: number): string {
  const a = ['', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ', 'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ', 'Seventeen ', 'Eighteen ', 'Nineteen '];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const inWords = (num: number): string => {
    if (isNaN(num) || num < 0) return '';
    if (num < 20) return a[num];
    if (num < 100) return b[Math.floor(num / 10)] + (num % 10 !== 0 ? ' ' + a[num % 10] : ' ');
    if (num < 1000) return a[Math.floor(num / 100)] + 'Hundred ' + (num % 100 !== 0 ? inWords(num % 100) : '');
    if (num < 100000) return inWords(Math.floor(num / 1000)) + 'Thousand ' + (num % 1000 !== 0 ? inWords(num % 1000) : '');
    if (num < 10000000) return inWords(Math.floor(num / 100000)) + 'Lakh ' + (num % 100000 !== 0 ? inWords(num % 100000) : '');
    return inWords(Math.floor(num / 10000000)) + 'Crore ' + (num % 10000000 !== 0 ? inWords(num % 10000000) : '');
  };

  const roundedAmount = Math.floor(Math.abs(Number(amount) || 0));
  if (roundedAmount === 0) return 'Zero Only';
  const result = inWords(roundedAmount);
  return (result || '').trim() + ' Only';
}

const ITEMS_PER_PAGE = 4;

export default function SalesOrderPDF({ orderId, includeMRP = true, onClose }: SalesOrderPDFProps) {
  const [order, setOrder] = useState<any>(null);
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadOrderData();
  }, [orderId]);

  const loadOrderData = async () => {
    try {
      const [orderRes, itemsRes] = await Promise.all([
        supabase
          .from('sales_orders')
          .select(`
            *,
            customer:customers(mobile, name, email),
            salesman:salesman_id(name, salesman_code)
          `)
          .eq('id', orderId)
          .single(),
        supabase
          .from('sales_order_items')
          .select('*')
          .eq('sales_order_id', orderId)
      ]);

      if (orderRes.error) throw orderRes.error;
      if (itemsRes.error) throw itemsRes.error;

      setOrder(orderRes.data);
      setItems(itemsRes.data);
    } catch (err: any) {
      console.error('Error loading order:', err);
    } finally {
      setLoading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
        <div className="bg-white rounded-lg p-8">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600"></div>
        </div>
      </div>
    );
  }

  if (!order) return null;

  const totalAmount = Number(order.total_amount || 0);
  const advanceReceived = Number(order.advance_received || 0);
  const balanceAmount = Number(order.balance_amount || 0);
  const totalPages = Math.ceil(items.length / ITEMS_PER_PAGE) || 1;

  return createPortal(
    <div className="fixed inset-0 bg-black/70 flex items-start justify-center z-[9999] p-4 pt-12 overflow-auto print:static print:block print:p-0 print:bg-white" id="sales-order-print-area">
      <div className="relative print:static flex flex-col gap-8 print:gap-0 items-center">

        {/* Control Header */}
        <div className="bg-[#6b2c21] p-2 flex justify-between items-center print:hidden rounded-t-lg shadow-lg w-full mb-0 border-b border-white/10"
             style={{ width: '8.268in' }}>
          <div className="flex items-center gap-2">
            <span className="bg-white/10 text-[10px] text-white/70 px-2 py-0.5 rounded font-mono font-bold tracking-tight">8.268" × 5.945" A5L</span>
            <h3 className="text-xs font-bold text-white uppercase tracking-widest">Sales Order Preview ({totalPages} {totalPages > 1 ? 'Pages' : 'Page'})</h3>
          </div>
          <div className="flex gap-2">
            <button onClick={handlePrint} className="px-3 py-1 bg-white text-[#6b2c21] rounded hover:bg-gray-100 flex items-center shadow-sm font-bold text-[10px] transition-all uppercase">
              <Printer className="w-3 h-3 mr-1.5" />
              Print Order
            </button>
            <button onClick={onClose} className="text-white hover:text-red-400 transition p-1 bg-white/10 rounded">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Pages */}
        {Array.from({ length: totalPages }).map((_, pageIndex) => {
          const isLastPage = pageIndex === totalPages - 1;
          const pageItems = items.slice(pageIndex * ITEMS_PER_PAGE, (pageIndex + 1) * ITEMS_PER_PAGE);

          return (
            <div
              key={pageIndex}
              className="bg-white shadow-2xl relative overflow-hidden print:shadow-none print:m-0 printable-page"
              style={{
                width: '8.268in',
                height: '5.945in',
                minWidth: '8.268in',
                minHeight: '5.945in',
                boxSizing: 'border-box',
                padding: '24mm 0.35in 30mm 0.35in',
                fontFamily: "'Times New Roman', serif",
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-start'
              }}
            >
              <div className="w-full">
                {/* Header: IDs at top-right (same as invoice) */}
                <div className="flex justify-between items-start mb-1">
                  <div className="flex-1 flex justify-start">
                    {/* Reserved for pre-printed letterhead */}
                  </div>
                  <div className="text-right text-[10px] leading-tight font-bold text-gray-800 space-y-0.5 mt-1">
                    <p>GSTIN: 08AAHCJ1262F1ZQ</p>
                    <p>CIN: U47820RJ2025PTC108418</p>
                    <p className="text-[8px] text-gray-400 font-sans">Page {pageIndex + 1} of {totalPages}</p>
                  </div>
                </div>

                {/* Document Title */}
                <div className="text-center mb-1">
                  <p className="text-[#6b2c21] text-[11pt] font-bold tracking-widest uppercase font-sans border-b border-[#6b2c21]/20 pb-0.5 inline-block">ORDER — ADVANCE RECEIPT</p>
                </div>

                {/* Meta Row */}
                <div className="flex justify-between items-end text-[10px] mb-1 px-1 font-sans border-b border-gray-100 pb-1">
                  <div className="space-y-0.5">
                    <div className="flex h-3.5 items-center"><span className="text-gray-400 font-bold uppercase text-[7px] w-20 text-right mr-3">ORDER NO:</span> <span className="font-bold text-[#6b2c21]">{order.order_number}</span></div>
                    <div className="flex h-3.5 items-center"><span className="text-gray-400 font-bold uppercase text-[7px] w-20 text-right mr-3">DATE:</span> <span className="font-bold">{new Date(order.order_date).toLocaleDateString('en-GB')}</span></div>
                    <div className="flex h-3.5 items-center"><span className="text-gray-400 font-bold uppercase text-[7px] w-20 text-right mr-3">DELIVERY BY:</span> <span className="font-bold">{order.expected_delivery_date ? new Date(order.expected_delivery_date).toLocaleDateString('en-GB') : 'N/A'}</span></div>
                  </div>
                  <div className="text-right space-y-0.5 flex flex-col items-end">
                    <div className="flex h-3.5 items-center"><span className="text-gray-400 font-bold uppercase text-[7px] mr-3">CUSTOMER:</span> <span className="font-bold">{order.customer?.name || 'CASH SALE'}</span></div>
                    {order.customer?.mobile && <div className="flex h-3.5 items-center"><span className="text-gray-400 font-bold uppercase text-[7px] mr-3">MOBILE:</span> <span className="font-bold tracking-widest">{order.customer?.mobile}</span></div>}
                    <div className="flex h-3.5 items-center"><span className="text-gray-400 font-bold uppercase text-[7px] mr-3">SALESMAN:</span> <span className="font-bold">{order.salesman?.salesman_code || '-'}</span></div>
                  </div>
                </div>

                {/* Items Table — same structure as SalesInvoicePDF */}
                <table className="w-full text-left text-[9px] border-collapse font-sans mb-1">
                  <thead>
                    <tr className="bg-[#fcf8f8] border-y border-[#6b2c21]/10">
                      <th className="py-1 px-2 w-8 text-[#6b2c21] font-bold uppercase text-[7.5px]">SN</th>
                      <th className="py-1 px-2 text-left text-[#6b2c21] font-bold uppercase text-[7.5px]">Description</th>
                      <th className="py-1 px-2 text-center w-14 text-[#6b2c21] font-bold uppercase text-[7.5px]">Qty</th>
                      <th className="py-1 px-2 text-left w-24 text-[#6b2c21] font-bold uppercase text-[7.5px]">Salesman</th>
                      <th className="py-1 px-2 text-right w-16 text-[#6b2c21] font-bold uppercase text-[7.5px]">Disc%</th>
                      {includeMRP && <th className="py-1 px-2 text-right w-22 text-[#6b2c21] font-bold uppercase text-[7.5px]">Rate</th>}
                      {includeMRP && <th className="py-1 px-2 text-right w-24 text-[#6b2c21] font-bold uppercase text-[7.5px]">Amount</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {pageItems.map((item, idx) => (
                      <tr key={idx} className="border-b border-gray-50/50">
                        <td className="py-1 px-2 text-gray-400">{pageIndex * ITEMS_PER_PAGE + idx + 1}</td>
                        <td className="py-1 px-2">
                          <span className="text-gray-800 font-semibold uppercase text-[8.5px] max-w-[280px] block">
                            {item.product_description}
                          </span>
                          {item.hsn_code && (
                            <span className="text-[6px] text-gray-400 font-normal block">HSN: {item.hsn_code}</span>
                          )}
                        </td>
                        <td className="py-1 px-2 text-center font-bold text-gray-800">{item.quantity}</td>
                        <td className="py-1 px-2 text-left text-gray-600 text-[8px] font-bold">
                          {order.salesman?.salesman_code || '-'}
                        </td>
                        <td className="py-1 px-2 text-right text-gray-600">{item.discount_percentage || 0}%</td>
                        {includeMRP && <td className="py-1 px-2 text-right text-gray-600">{Number(item.mrp || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>}
                        {includeMRP && <td className="py-1 px-2 text-right font-bold text-gray-900">{Number((item.mrp * item.quantity) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>}
                      </tr>
                    ))}
                    {/* Fill empty rows */}
                    {pageItems.length < ITEMS_PER_PAGE && Array.from({ length: ITEMS_PER_PAGE - pageItems.length }).map((_, i) => (
                      <tr key={`empty-${i}`} className="h-8">
                        <td colSpan={includeMRP ? 7 : 5}></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Spacer */}
              <div className="flex-1"></div>

              {isLastPage ? (
                <div className="w-full font-sans">
                  {/* Totals Section */}
                  <div className="flex justify-between items-start pt-1 mb-1 border-t border-gray-100">
                    <div className="flex-1 pr-6">
                      {includeMRP && (
                        <>
                          <p className="text-[6.5px] text-gray-400 font-bold uppercase mb-0.5">Amount In Words</p>
                          <div className="text-[8px] italic font-semibold text-gray-600 leading-tight">{amountToWords(advanceReceived)}</div>
                        </>
                      )}
                      {order.notes && (
                        <div className="mt-2">
                          <p className="text-[6.5px] text-gray-400 font-bold uppercase mb-0.5">Notes</p>
                          <p className="text-[8px] text-gray-600 leading-tight">{order.notes}</p>
                        </div>
                      )}
                    </div>

                    {includeMRP && (
                      <div className="w-44 space-y-0.5 text-[8.5px] text-gray-700">
                        <div className="flex justify-between"><span>Total Amount:</span> <span>₹{totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span></div>
                        {advanceReceived > 0 && (
                          <div className="flex justify-between text-green-700 font-medium">
                            <span>Advance Received:</span>
                            <span>₹{advanceReceived.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                          </div>
                        )}
                        <div className="flex justify-between items-center border-t border-gray-300 pt-0.5 mt-0.5">
                          <span className="font-bold text-[9px] text-[#6b2c21] uppercase">Balance Amount</span>
                          <span className="font-black text-[12px] text-[#6b2c21]">₹{balanceAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                        </div>
                        <div className="flex justify-between items-center border-t border-gray-100 pt-0.5 mt-0.5">
                          <span className="text-[7.5px] font-bold text-gray-600 uppercase">Status</span>
                          <span className={`text-[8.5px] font-bold ${order.status === 'invoiced' ? 'text-green-700' : 'text-orange-600'}`}>
                            {order.status?.toUpperCase() || 'PENDING'}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Footer Boxes — same as invoice */}
                  <div className="flex border border-gray-400 p-0 items-stretch overflow-hidden min-h-[0.7in]">
                    <div className="flex-1 p-1 bg-white border-r border-gray-400">
                      <p className="text-[8px] font-bold text-gray-900 border-b border-gray-200 inline-block mb-1">TERMS & CONDITIONS</p>
                      <ul className="text-[6.5px] space-y-0 list-disc pl-3 text-gray-600 font-medium leading-tight">
                        <li>This is an advance receipt only. Final invoice will be issued at the time of delivery.</li>
                        <li>Goods once booked cannot be cancelled. Subject to Jaipur Jurisdiction. E. &amp; O.E.</li>
                      </ul>
                    </div>
                    <div className="w-52 bg-white p-1 text-right flex flex-col justify-between">
                      <div>
                        <p className="text-[9px] font-bold text-gray-900 leading-none">FOR PRATAPSONS HERITAGE 1954</p>
                        <p className="text-[7px] text-gray-500 font-semibold mt-0.5">A unit of Jannki Fashion and Retail Private Limited</p>
                      </div>
                      <div className="mt-2 pt-1 flex justify-center border-t border-gray-100">
                        <p className="text-[7.5px] font-bold text-gray-300 uppercase tracking-widest">Authorized Signatory</p>
                      </div>
                    </div>
                  </div>

                  {/* Bottom Address Bar */}
                  <div className="mt-1 text-center border-t border-gray-50 pt-1">
                    <p className="text-[8.5px] font-bold text-gray-700 tracking-tight leading-none">Showroom: J-54 Krishna Marg, Prithvi Raj Road, Near Hotel Park Prime, C-Scheme, Jaipur - 302001</p>
                    <div className="flex justify-center gap-3 text-[6.5px] text-gray-400 font-bold uppercase mt-1">
                      <span>Contact: 90018-02294</span>
                      <span className="text-[#6b2c21] opacity-20">|</span>
                      <span>Email: pratapsonsheritage1954@gmail.com</span>
                      <span className="text-[#6b2c21] opacity-20">|</span>
                      <span>Web: www.pratapsons.com</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="w-full text-center text-[9px] text-gray-400 italic py-4 border-t border-gray-100 font-bold uppercase tracking-widest">
                  Continued on next page...
                </div>
              )}
            </div>
          );
        })}
      </div>

      <style>{`
        @media print {
          @page {
             size: 8.268in 5.945in landscape;
             margin: 0 !important;
          }

          #root {
            display: none !important;
            height: 0 !important;
            overflow: hidden !important;
          }

          html, body {
            margin: 0 !important;
            padding: 0 !important;
            height: auto !important;
            overflow: visible !important;
            background: white !important;
          }

          #sales-order-print-area {
            position: relative !important;
            width: 8.268in !important;
            height: auto !important;
            display: block !important;
            margin: 0 !important;
            padding: 0 !important;
            visibility: visible !important;
            z-index: 99999 !important;
          }

          .printable-page {
            width: 8.268in !important;
            height: 5.945in !important;
            position: relative !important;
            margin: 0 !important;
            padding: 24mm 0.35in 30mm 0.35in !important;
            box-sizing: border-box !important;
            background: white !important;
            overflow: hidden !important;
            page-break-inside: avoid !important;
            break-inside: avoid-page !important;
            display: flex !important;
            flex-direction: column !important;
            visibility: visible !important;
          }

          .printable-page:not(:last-child) {
            page-break-after: always !important;
            break-after: page !important;
          }

          .print\\:hidden, button, .lucide {
            display: none !important;
          }

          table { display: table !important; width: 100% !important; }
          thead { display: table-header-group !important; }
          tbody { display: table-row-group !important; }
          tr { display: table-row !important; }
          th, td { display: table-cell !important; }
          .flex { display: flex !important; }
          .justify-between { justify-content: space-between !important; }
          .items-start { align-items: flex-start !important; }
          .items-end { align-items: flex-end !important; }
          .items-center { align-items: center !important; }
        }
      `}</style>
    </div>,
    document.body
  );
}
