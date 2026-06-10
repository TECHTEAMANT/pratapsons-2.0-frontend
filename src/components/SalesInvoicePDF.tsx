import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { salesApi } from '../lib/api';
import { X, Printer } from 'lucide-react';

interface SalesInvoicePDFProps {
  invoiceId: string;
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

export default function SalesInvoicePDF({ invoiceId, onClose }: SalesInvoicePDFProps) {
  const [invoice, setInvoice] = useState<any>(null);
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadInvoiceData();
  }, [invoiceId]);

  const loadInvoiceData = async () => {
    try {
      const res = await salesApi.getInvoiceById(invoiceId);
      if (res.success && res.data) {
        setInvoice(res.data);
        setItems(res.data.items || []);
      }
    } catch (err: any) {
      console.error('Error loading invoice:', err);
    } finally {
      setLoading(false);
    }
  };

  const handlePrint = () => { window.print(); };

  if (loading || !invoice) {
    return loading ? (
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[9999]">
        <div className="bg-white p-8 rounded-lg animate-pulse text-emerald-600 font-bold">LOADING INVOICE...</div>
      </div>
    ) : null;
  }

  // RECONCILIATION LOGIC
  const activeItems = (items && items.length > 0) ? items : (invoice.items || []);
  const salesReturns = invoice.sales_returns || [];
  const returnsTotalFixed = salesReturns.reduce((sum: number, r: any) => sum + Number(r.total_return_amount || 0), 0);
  const returnItems = salesReturns.flatMap((r: any) => r.items || []);

  const displayItems = activeItems.map((item: any) => {
    const itemBarcode = String(item.barcode_8digit || '').trim().toUpperCase();
    const itemDesign = String(item.design_no || '').trim().toUpperCase();
    const itemDesc = String(item.product_description || '').trim().toUpperCase();
    const itemHsn = String(item.hsn_code || '').trim().toUpperCase();

    const returnedQty = returnItems
      .filter((ri: any) => {
        const riBarcode = String(ri.barcode_8digit || '').trim().toUpperCase();
        const riDesign = String(ri.design_no || '').trim().toUpperCase();
        const riDesc = String(ri.product_description || '').trim().toUpperCase();
        const riHsn = String(ri.hsn_code || '').trim().toUpperCase();

        const matchBarcode = (riBarcode === itemBarcode && itemBarcode);
        const matchDesign = (riDesign === itemDesign && itemDesign);
        const matchNumeric = (parseInt(riBarcode) === parseInt(itemBarcode) && !isNaN(parseInt(riBarcode)) && itemBarcode);
        const matchDesc = (riDesc === itemDesc && riHsn === itemHsn && itemDesc);

        return matchBarcode || matchDesign || matchNumeric || matchDesc;
      })
      .reduce((s: number, ri: any) => s + Number(ri.quantity || 0), 0);
    
    return {
      ...item,
      active_quantity: Math.max(0, Number(item.quantity || 0) - returnedQty),
      returned_quantity: returnedQty
    };
  }).filter((item: any) => item.active_quantity > 0);

  const trueTotalMrp = displayItems.reduce((sum: number, item: any) => sum + (Number(item.mrp || 0) * Number(item.active_quantity)), 0);
  const totalDiscItems = displayItems.reduce((sum: number, item: any) => sum + (Number(item.discount || 0) * Number(item.active_quantity)), 0);
  const totalQty = displayItems.reduce((sum: number, item: any) => sum + Number(item.active_quantity), 0);
  const storedCharges = Number(invoice.additional_charges_total || 0);

  const totalVoucherDisc = Number(invoice.voucher_discount || 0);
  const totalSpecialDisc = Number(invoice.special_discount || 0);
  const totalLoyaltyDisc = Number(invoice.loyalty_redemption_amount || 0);
  const totalCouponAmt = Number(invoice.coupon_amount || 0);

  const totalTaxable = Number(invoice.taxable_value || 0);
  const totalGst = Number(invoice.total_gst || 0);
  
  // Billing Rule: Higher of Item Disc or Voucher Disc
  const effectiveBaseDiscount = Math.max(totalDiscItems, totalVoucherDisc);
  const netPayable = Math.max(0, trueTotalMrp - effectiveBaseDiscount - totalSpecialDisc - totalLoyaltyDisc - totalCouponAmt + storedCharges);

  return createPortal(
    <div className="fixed inset-0 bg-black/70 flex items-start justify-center z-[9999] p-4 pt-12 overflow-auto print:static print:block print:p-0 print:bg-white" id="sales-invoice-print-area">
      <div className="relative print:static flex flex-col gap-8 print:gap-0 items-center">
        
        <div className="bg-[#1e293b] p-3 flex justify-between items-center print:hidden rounded-t-lg shadow-xl w-full" style={{ width: '8.268in' }}>
          <div className="flex items-center gap-3">
             <div className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${invoice.payment_status === 'paid' ? 'bg-emerald-500 text-white' : 'bg-orange-500 text-white'}`}>
                {invoice.payment_status}
             </div>
             <h3 className="text-white font-bold text-sm tracking-tight">Invoice: {invoice.invoice_number}</h3>
          </div>
          <div className="flex gap-2">
            <button onClick={handlePrint} className="px-3 py-1.5 bg-emerald-600 text-white rounded hover:bg-emerald-700 flex items-center shadow-lg font-bold text-xs uppercase transition-colors">
              <Printer className="w-4 h-4 mr-2" /> Print Invoice
            </button>
            <button onClick={onClose} className="text-white hover:text-red-400 p-1 bg-white/10 rounded transition-colors"><X className="w-5 h-5" /></button>
          </div>
        </div>

        {(() => {
          const totalPages = Math.ceil(displayItems.length / ITEMS_PER_PAGE) || 1;
          return Array.from({ length: totalPages }).map((_, pageIndex) => {
            const isLastPage = pageIndex === totalPages - 1;
            const pageItems = displayItems.slice(pageIndex * ITEMS_PER_PAGE, (pageIndex + 1) * ITEMS_PER_PAGE);
            return (
            <div key={pageIndex} className="bg-white shadow-2xl relative print:shadow-none print:m-0 printable-page" 
              style={{ width: '8.268in', height: '5.945in', padding: '18mm 0.35in 25mm 0.35in', boxSizing: 'border-box', fontFamily: "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif", display: 'flex', flexDirection: 'column' }}>
              
              <div className="w-full">
                <div className="flex justify-between items-start mb-2">
                  <div>
                     <h1 className="text-2xl font-black text-gray-900 tracking-tighter uppercase leading-none">Pratap Sons</h1>
                     <p className="text-[9px] text-gray-500 font-bold uppercase tracking-widest mt-1">Retail Excellence Since 1954</p>
                  </div>
                  <div className="text-right text-[12px] leading-tight font-bold text-gray-800">
                    <p>GSTIN: 08AAHCJ1262F1ZQ</p>
                    <p className="text-[10px] text-gray-400">Page {pageIndex + 1} of {totalPages}</p>
                  </div>
                </div>

                <div className="flex justify-between items-end text-[13px] mb-2 px-1 border-y-2 border-gray-900 py-1 font-bold">
                  <div>
                    <div>INV: {invoice.invoice_number}</div>
                    <div>DATE: {new Date(invoice.invoice_date).toLocaleDateString('en-GB')}</div>
                  </div>
                  <div className="text-right">
                    <div className="uppercase">CUST: {invoice.customer_name || 'CASH SALE'}</div>
                    {invoice.customer_mobile && <div>MOB: {invoice.customer_mobile}</div>}
                  </div>
                </div>

                <table className="w-full text-left text-[12px] border-collapse mb-1">
                  <thead>
                    <tr className="border-b-2 border-gray-900 uppercase text-[10px] font-black">
                      <th className="py-1 px-1 w-8">#</th>
                      <th className="py-1 px-1">Description</th>
                      <th className="py-1 px-1 w-16 text-center">HSN</th>
                      <th className="py-1 px-1 w-8 text-center">Qty</th>
                      <th className="py-1 px-1 w-20 text-right">Rate</th>
                      <th className="py-1 px-1 w-20 text-right">Disc</th>
                      <th className="py-1 px-1 w-24 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageItems.map((item: any, idx: number) => {
                      const unitPrice = Number(item.mrp || 0) - Number(item.discount || 0);
                      return (
                      <tr key={idx} className="border-b border-gray-100 font-medium">
                        <td className="py-1 px-1 text-gray-400">{pageIndex * ITEMS_PER_PAGE + idx + 1}</td>
                        <td className="py-1 px-1 uppercase leading-tight">
                           {item.product_description || 'Item'}
                           {item.returned_quantity > 0 && <span className="ml-2 text-[9px] bg-purple-100 text-purple-700 px-1 rounded font-bold">RTN: {item.returned_quantity}</span>}
                        </td>
                        <td className="py-1 px-1 text-center">{item.hsn_code || '-'}</td>
                        <td className="py-1 px-1 text-center font-bold">{item.active_quantity}</td>
                        <td className="py-1 px-1 text-right">{Number(item.mrp || 0).toFixed(2)}</td>
                        <td className="py-1 px-1 text-right text-red-600">{(Number(item.discount || 0) * Number(item.active_quantity)).toFixed(2)}</td>
                        <td className="py-1 px-1 text-right font-bold">{(unitPrice * item.active_quantity).toFixed(2)}</td>
                      </tr>
                    )})}
                  </tbody>
                </table>
              </div>

              <div className="flex-1"></div>

              {isLastPage && (
                <div className="w-full pt-1 border-t-2 border-gray-900 mt-2">
                    <div className="flex justify-between items-start">
                      <div className="flex-1 pr-8">
                        <p className="text-[9px] text-gray-400 font-black uppercase">Amount In Words</p>
                        <p className="text-xs italic font-bold text-gray-700 mb-2">{amountToWords(netPayable)}</p>
                        
                        <div className="bg-gray-50 p-2 rounded border border-gray-200">
                           <p className="text-[9px] font-black border-b border-gray-300 pb-1 mb-1 uppercase text-gray-500">Settlement Breakdown</p>
                           <table className="w-full text-[11px] font-bold leading-tight">
                              <tbody>
                                {(() => {
                                  const receipts = (invoice.receipt_items || []).map((ri: any) => ({ mode: `RCP ${ri.receipt?.receipt_number || ''}`, amount: Number(ri.amount_paid) }));
                                  const coupons = (invoice.coupon_applications || []).map((ca: any) => ({ mode: `Coupon ${ca.coupon?.coupon_no || ''}`, amount: Number(ca.amount_applied) }));
                                  const advances = (invoice.advance_applications || []).map((aa: any) => ({ mode: `Advance Apply`, amount: Number(aa.amount_applied) }));
                                  const notes = (invoice.credit_note_applications || []).map((cna: any) => ({ mode: `Credit Note`, amount: Number(cna.amount_applied) }));
                                  
                                  const otherPayments = typeof invoice.payment_details === 'string' ? JSON.parse(invoice.payment_details || '[]') : (invoice.payment_details || []);
                                  const normalizedOthers = Array.isArray(otherPayments) ? otherPayments : Object.entries(otherPayments).filter(([k]) => k !== 'items').map(([k,v]) => ({ mode: k, amount: Number(v) }));

                                  const all = [...normalizedOthers, ...receipts, ...coupons, ...advances, ...notes].filter(p => p.amount > 0.01);
                                  const totalApplied = all.reduce((s,p) => s + p.amount, 0);
                                  
                                  // Robust Amount Pending Calculation (Truth from Items)
                                  const calculatedPending = Math.max(0, netPayable - totalApplied - returnsTotalFixed);
                                  const adjustmentValue = 0;

                                  return (
                                    <>
                                      {all.map((p, i) => (
                                        <tr key={i} className="uppercase border-b border-gray-100 last:border-0">
                                          <td className="py-0.5">{p.mode}:</td>
                                          <td className="text-right py-0.5">₹{p.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                                        </tr>
                                      ))}
                                      {(returnsTotalFixed > 0 || adjustmentValue > 1) && (
                                        <tr className="uppercase text-purple-700 font-bold border-b border-gray-100 last:border-0">
                                          <td className="py-0.5">Returns / Adjustment:</td>
                                          <td className="text-right py-0.5">-₹{(returnsTotalFixed || adjustmentValue).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                                        </tr>
                                      )}
                                      <tr className={`border-t border-gray-400 mt-1 font-black ${calculatedPending > 1 ? 'text-red-700' : 'text-emerald-700'}`}>
                                        <td className="pt-1">BALANCE DUE:</td>
                                        <td className="text-right pt-1">₹{calculatedPending.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                                      </tr>
                                    </>
                                  );
                                })()}
                              </tbody>
                           </table>
                        </div>
                      </div>

                      <div className="w-56 font-black text-gray-900 leading-tight">
                        <table className="w-full text-sm">
                           <tbody>
                              <tr className="text-gray-500 font-bold"><td>TOTAL QTY:</td><td className="text-right">{totalQty}</td></tr>
                              <tr className="text-gray-500"><td>GROSS MRP:</td><td className="text-right">₹{trueTotalMrp.toFixed(2)}</td></tr>
                              {totalVoucherDisc > totalDiscItems ? (
                                 <tr className="text-red-600"><td>VOUCHER ({invoice.voucher_code}):</td><td className="text-right">-₹{totalVoucherDisc.toFixed(2)}</td></tr>
                               ) : (
                                 totalDiscItems > 0 && <tr className="text-red-600"><td>ITEM DISCOUNT:</td><td className="text-right">-₹{totalDiscItems.toFixed(2)}</td></tr>
                               )}
                               {totalLoyaltyDisc > 0 && <tr className="text-red-600"><td>LOYALTY REDEEM:</td><td className="text-right">-₹{totalLoyaltyDisc.toFixed(2)}</td></tr>}
                               {totalSpecialDisc > 0 && <tr className="text-red-600"><td>SPECIAL DISC:</td><td className="text-right">-₹{totalSpecialDisc.toFixed(2)}</td></tr>}
                               {totalCouponAmt > 0 && <tr className="text-red-600"><td>CREDIT COUPON:</td><td className="text-right">-₹{totalCouponAmt.toFixed(2)}</td></tr>}
                               {returnsTotalFixed > 0 && <tr className="text-purple-600"><td>RETURNS:</td><td className="text-right">-₹{returnsTotalFixed.toFixed(2)}</td></tr>}
                               {storedCharges > 0 && <tr className="text-blue-600"><td>CHARGES:</td><td className="text-right">+₹{storedCharges.toFixed(2)}</td></tr>}
                              
                              <tr className="border-t border-gray-200 text-gray-500 text-[11px] font-bold">
                                 <td className="pt-1 uppercase">Taxable Value:</td>
                                 <td className="text-right pt-1">₹{totalTaxable.toFixed(2)}</td>
                              </tr>
                              <tr className="text-gray-500 text-[11px] font-bold">
                                 <td className="uppercase">Total GST:</td>
                                 <td className="text-right">₹{totalGst.toFixed(2)}</td>
                              </tr>

                              <tr className="border-t-4 border-gray-900 text-2xl pt-2">
                                 <td className="pt-1">NET:</td>
                                 <td className="text-right pt-1">₹{netPayable.toFixed(2)}</td>
                              </tr>
                           </tbody>
                        </table>
                      </div>
                    </div>
                </div>
              )}
            </div>
          )});
        })()}
      </div>

      <style>{`
        @media print {
          @page { size: 8.268in 5.945in landscape; margin: 0 !important; }
          #root { display: none !important; }
          #sales-invoice-print-area { visibility: visible !important; display: block !important; margin: 0 !important; width: 100% !important; }
          .printable-page { page-break-after: always !important; visibility: visible !important; }
        }
      `}</style>
    </div>,
    document.body
  );
}
