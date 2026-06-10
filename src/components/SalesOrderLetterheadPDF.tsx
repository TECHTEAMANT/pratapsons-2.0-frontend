import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../lib/supabase';
import { X, Printer } from 'lucide-react';

interface SalesOrderLetterheadPDFProps {
  orderId: string;
  includeMRP?: boolean;
  onClose: () => void;
}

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

export default function SalesOrderLetterheadPDF({ orderId, includeMRP = true, onClose }: SalesOrderLetterheadPDFProps) {
  const [order, setOrder] = useState<any>(null);
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { loadOrderData(); }, [orderId]);

  const loadOrderData = async () => {
    try {
      const [orderRes, itemsRes, invoiceRes] = await Promise.all([
        supabase.from('sales_orders').select(`*, customer:customers(mobile, name, email), salesman:salesman_id(name, salesman_code), advances:sales_order_advances(*)`).eq('id', orderId).single(),
        supabase.from('sales_order_items').select('*, salesman:salesman_id(name, salesman_code)').eq('sales_order_id', orderId),
        supabase.from('sales_invoices').select('invoice_number').eq('sales_order_id', orderId).maybeSingle()
      ]);
      if (orderRes.error) throw orderRes.error;
      if (itemsRes.error) throw itemsRes.error;
      
      const orderData = orderRes.data;
      if (invoiceRes.data) {
        orderData.linked_invoice_number = invoiceRes.data.invoice_number;
      }

      setOrder(orderData);
      setItems(itemsRes.data);
    } catch (err: any) {
      console.error('Error loading order:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[9999]">
      <div className="bg-white rounded-lg p-8 shadow-xl">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#6b2c21]"></div>
      </div>
    </div>
  );

  if (!order) return null;

  const totalAmount = Number(order.total_amount || 0);
  const advanceReceived = Number(order.advance_received || 0);
  const balanceAmount = Number(order.balance_amount || 0);
  const totalPages = Math.ceil(items.length / ITEMS_PER_PAGE) || 1;

  return createPortal(
    <div className="fixed inset-0 bg-black/70 flex items-start justify-center z-[9999] p-4 pt-12 overflow-auto print:static print:block print:p-0 print:bg-white" id="sales-order-letterhead-print-area">
      <div className="relative print:static flex flex-col gap-4 print:gap-0 items-center">

        {/* Control bar */}
        <div className="bg-[#6b2c21] p-2 flex justify-between items-center print:hidden rounded-t-lg shadow-lg w-full max-w-[8.268in]">
          <div className="flex items-center gap-2">
            <span className="bg-white/20 text-[10px] text-white px-2 py-0.5 rounded font-bold">LETTERHEAD MODE</span>
            <span className="text-white text-xs font-bold uppercase tracking-tight">Order: {order.order_number}</span>
          </div>
          <div className="flex gap-2">
            <button onClick={() => window.print()} className="px-3 py-1 bg-white text-[#6b2c21] rounded hover:bg-gray-100 flex items-center shadow-sm font-bold text-[10px] uppercase">
              <Printer className="w-3 h-3 mr-1.5" /> Print
            </button>
            <button onClick={onClose} className="text-white hover:text-red-400 p-1 bg-white/10 rounded">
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
              className="bg-white shadow-2xl relative print:shadow-none print:m-0 printable-page"
              style={{
                width: '8.268in', height: '5.945in',
                boxSizing: 'border-box',
                fontFamily: "'Times New Roman', serif",
                display: 'flex', flexDirection: 'column'
              }}
            >
              {/* Blank header for letterhead pre-print */}
              <div style={{ height: '24mm', width: '100%' }}></div>

              {/* Content area */}
              <div style={{ flex: 1, padding: '2mm 9mm 0 9mm', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>

                {/* Document meta row */}
                <div className="flex justify-between items-start mb-1">
                  <div style={{ fontSize: '9px', lineHeight: '1.4', fontFamily: 'sans-serif', fontWeight: 'bold', color: '#6b2c21' }}>
                    ORDER — ADVANCE RECEIPT
                  </div>
                  <div style={{ fontSize: '8px', fontFamily: 'sans-serif', textAlign: 'right', color: '#555' }}>
                    <div>Page {pageIndex + 1} of {totalPages}</div>
                  </div>
                </div>

                <div className="flex justify-between items-end mb-1 pb-1 border-b" style={{ borderColor: '#e5e7eb', fontSize: '9px', fontFamily: 'sans-serif' }}>
                  <div style={{ lineHeight: '1.5' }}>
                    <div><span style={{ color: '#9ca3af', fontWeight: 'bold', fontSize: '7px', textTransform: 'uppercase' }}>Order No: </span><span style={{ fontWeight: 'bold', color: '#6b2c21' }}>{order.order_number}</span></div>
                    {order.advances?.[0]?.receipt_number && (
                      <div><span style={{ color: '#9ca3af', fontWeight: 'bold', fontSize: '7px', textTransform: 'uppercase' }}>Receipt No: </span><span style={{ fontWeight: 'bold', color: '#111827' }}>{order.advances[0].receipt_number}</span></div>
                    )}
                    {/* <div><span style={{ color: '#9ca3af', fontWeight: 'bold', fontSize: '7px', textTransform: 'uppercase' }}>Invoice No: </span><span style={{ fontWeight: 'bold', color: '#111827' }}>{order.linked_invoice_number || 'Pending'}</span></div> */}
                    <div><span style={{ color: '#9ca3af', fontWeight: 'bold', fontSize: '7px', textTransform: 'uppercase' }}>Date: </span><span style={{ fontWeight: 'bold' }}>{new Date(order.order_date).toLocaleDateString('en-GB')}</span></div>
                    <div><span style={{ color: '#9ca3af', fontWeight: 'bold', fontSize: '7px', textTransform: 'uppercase' }}>Expected Delivery: </span><span style={{ fontWeight: 'bold' }}>{order.expected_delivery_date ? new Date(order.expected_delivery_date).toLocaleDateString('en-GB') : 'N/A'}</span></div>
                  </div>
                  <div style={{ textAlign: 'right', lineHeight: '1.5' }}>
                    <div><span style={{ color: '#9ca3af', fontWeight: 'bold', fontSize: '7px', textTransform: 'uppercase' }}>Customer: </span><span style={{ fontWeight: 'bold' }}>{order.customer?.name || 'CASH SALE'}</span></div>
                    {order.customer?.mobile && <div><span style={{ color: '#9ca3af', fontWeight: 'bold', fontSize: '7px', textTransform: 'uppercase' }}>Mobile: </span><span style={{ fontWeight: 'bold' }}>{order.customer?.mobile}</span></div>}
                    {/* <div><span style={{ color: '#9ca3af', fontWeight: 'bold', fontSize: '7px', textTransform: 'uppercase' }}>Salesman: </span><span style={{ fontWeight: 'bold' }}>{order.salesman?.salesman_code || (order.salesman?.name ? order.salesman?.name : (order.salesman_id ? `ID:${order.salesman_id.substring(0,8)}` : '-'))}</span></div> */}
                  </div>
                </div>

                {/* Items table */}
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '9px', fontFamily: 'sans-serif', marginBottom: '4px' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#fef9f9', borderTop: '1px solid #e5e7eb', borderBottom: '1px solid #e5e7eb' }}>
                      <th style={{ textAlign: 'left', padding: '3px 4px', color: '#6b2c21', fontWeight: 'bold', fontSize: '7px', textTransform: 'uppercase', width: '24px' }}>SN</th>
                      <th style={{ textAlign: 'left', padding: '3px 4px', color: '#6b2c21', fontWeight: 'bold', fontSize: '7px', textTransform: 'uppercase' }}>Description</th>
                      <th style={{ textAlign: 'center', padding: '3px 4px', color: '#6b2c21', fontWeight: 'bold', fontSize: '7px', textTransform: 'uppercase', width: '36px' }}>Qty</th>
                      <th style={{ textAlign: 'left', padding: '3px 4px', color: '#6b2c21', fontWeight: 'bold', fontSize: '7px', textTransform: 'uppercase', width: '80px' }}>Salesman</th>
                      {includeMRP && <th style={{ textAlign: 'right', padding: '3px 4px', color: '#6b2c21', fontWeight: 'bold', fontSize: '7px', textTransform: 'uppercase', width: '72px' }}>Rate</th>}
                      {includeMRP && <th style={{ textAlign: 'right', padding: '3px 4px', color: '#6b2c21', fontWeight: 'bold', fontSize: '7px', textTransform: 'uppercase', width: '80px' }}>Amount</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {pageItems.map((item, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid #f9fafb' }}>
                        <td style={{ padding: '3px 4px', color: '#9ca3af' }}>{pageIndex * ITEMS_PER_PAGE + idx + 1}</td>
                        <td style={{ padding: '3px 4px', fontWeight: '600', color: '#1f2937', textTransform: 'uppercase' }}>{item.product_description}</td>
                        <td style={{ padding: '3px 4px', textAlign: 'center', fontWeight: 'bold' }}>{item.quantity}</td>
                        <td style={{ padding: '3px 4px', color: '#374151', fontWeight: 'bold' }}>{order.salesman?.salesman_code || '-'}</td>
                        {includeMRP && <td style={{ padding: '3px 4px', textAlign: 'right', color: '#4b5563' }}>{Number(item.mrp || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>}
                        {includeMRP && <td style={{ padding: '3px 4px', textAlign: 'right', fontWeight: 'bold', color: '#1f2937' }}>{Number((item.mrp * item.quantity) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>}
                      </tr>
                    ))}
                    {pageItems.length < ITEMS_PER_PAGE && Array.from({ length: ITEMS_PER_PAGE - pageItems.length }).map((_, i) => (
                      <tr key={`e-${i}`} style={{ height: '20px' }}><td colSpan={includeMRP ? 6 : 4}></td></tr>
                    ))}
                  </tbody>
                </table>

                <div style={{ flex: 1 }}></div>

                {isLastPage && (
                  <div style={{ fontFamily: 'sans-serif' }}>
                    {/* Totals row */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderTop: '1px solid #e5e7eb', paddingTop: '4px', marginBottom: '4px' }}>
                      <div style={{ flex: 1, paddingRight: '16px' }}>
                        {includeMRP && (
                          <>
                            <div style={{ fontSize: '6.5px', color: '#9ca3af', fontWeight: 'bold', textTransform: 'uppercase', marginBottom: '1px' }}>Advance Received (In Words)</div>
                            <div style={{ fontSize: '8px', fontStyle: 'italic', fontWeight: '600', color: '#374151' }}>{amountToWords(advanceReceived)}</div>
                          </>
                        )}
                        {order.notes && (
                          <div style={{ marginTop: '4px' }}>
                            <div style={{ fontSize: '6.5px', color: '#9ca3af', fontWeight: 'bold', textTransform: 'uppercase' }}>Notes</div>
                            <div style={{ fontSize: '8px', color: '#374151' }}>{order.notes}</div>
                          </div>
                        )}
                      </div>
                      {includeMRP && (
                        <div style={{ width: '160px', fontSize: '8.5px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
                            <span>Total Amount:</span>
                            <span>₹{totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                          </div>
                          {advanceReceived > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px', color: '#15803d', fontWeight: '500' }}>
                              <span>Advance Received:</span>
                              <span>₹{advanceReceived.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                            </div>
                          )}
                          <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #d1d5db', paddingTop: '2px', marginTop: '2px' }}>
                            <span style={{ fontWeight: 'bold', color: '#6b2c21', fontSize: '9px', textTransform: 'uppercase' }}>Balance Amount</span>
                            <span style={{ fontWeight: '900', fontSize: '12px', color: '#6b2c21' }}>₹{balanceAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #f3f4f6', paddingTop: '2px', marginTop: '2px' }}>
                            <span style={{ fontSize: '7.5px', fontWeight: 'bold', color: '#374151', textTransform: 'uppercase' }}>Status</span>
                            <span style={{ fontSize: '8.5px', fontWeight: 'bold', color: order.status === 'invoiced' ? '#15803d' : '#d97706' }}>{order.status?.toUpperCase() || 'PENDING'}</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Footer boxes — same style as invoice */}
                    <div style={{ display: 'flex', border: '1px solid #9ca3af', overflow: 'hidden', minHeight: '50px' }}>
                      <div style={{ flex: 1, padding: '4px 6px', borderRight: '1px solid #9ca3af', backgroundColor: 'white' }}>
                        <div style={{ fontSize: '8px', fontWeight: 'bold', color: '#1f2937', borderBottom: '1px solid #e5e7eb', paddingBottom: '1px', marginBottom: '3px', display: 'inline-block' }}>TERMS & CONDITIONS</div>
                        <ul style={{ fontSize: '6.5px', color: '#4b5563', fontWeight: '500', lineHeight: '1.4', paddingLeft: '12px', margin: 0 }}>
                          <li>This is an advance receipt only. Final invoice will be issued at the time of delivery.</li>
                          <li>Goods once booked cannot be cancelled. Subject to Jaipur Jurisdiction. E. &amp; O.E.</li>
                        </ul>
                      </div>
                      <div style={{ width: '200px', padding: '4px 6px', backgroundColor: 'white', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', textAlign: 'right' }}>
                        <div>
                          <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#1f2937', lineHeight: '1.2' }}>FOR PRATAPSONS HERITAGE 1954</div>
                          <div style={{ fontSize: '7px', color: '#6b7280', fontWeight: '600', marginTop: '1px' }}>A unit of Jannki Fashion and Retail Private Limited</div>
                        </div>
                        <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: '3px', textAlign: 'center' }}>
                          <span style={{ fontSize: '7.5px', fontWeight: 'bold', color: '#d1d5db', textTransform: 'uppercase', letterSpacing: '1px' }}>Authorized Signatory</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                {!isLastPage && (
                  <div style={{ textAlign: 'center', fontSize: '10px', color: '#9ca3af', fontStyle: 'italic', padding: '8px 0', borderTop: '1px solid #f3f4f6', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '2px' }}>
                    Continued on next page...
                  </div>
                )}
              </div>

              {/* Blank footer for letterhead pre-print */}
              <div style={{ height: '30mm', width: '100%' }}></div>
            </div>
          );
        })}
      </div>

      <style>{`
        @media print {
          @page { size: 8.268in 5.8in landscape; margin: 0 !important; }
          #root { display: none !important; height: 0 !important; overflow: hidden !important; }
          html, body { margin: 0 !important; padding: 0 !important; height: auto !important; overflow: visible !important; background: white !important; }
          #sales-order-letterhead-print-area { position: relative !important; width: 8.268in !important; height: auto !important; display: block !important; margin: 0 !important; padding: 0 !important; visibility: visible !important; z-index: 99999 !important; }
          .printable-page { width: 8.268in !important; height: 5.945in !important; position: relative !important; margin: 0 !important; padding: 0 !important; overflow: hidden !important; page-break-inside: avoid !important; break-inside: avoid-page !important; display: flex !important; flex-direction: column !important; visibility: visible !important; }
          .printable-page:not(:last-child) { page-break-after: always !important; break-after: page !important; }
          .print\\:hidden, button, .lucide { display: none !important; }
        }
      `}</style>
    </div>,
    document.body
  );
}
