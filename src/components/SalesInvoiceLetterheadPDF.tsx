import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { salesApi } from '../lib/api';
import { X, Printer } from 'lucide-react';

interface SalesInvoiceLetterheadPDFProps {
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

const ITEMS_PER_PAGE = 5;

export default function SalesInvoiceLetterheadPDF({ invoiceId, onClose }: SalesInvoiceLetterheadPDFProps) {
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
      <div className="fixed inset-0 bg-white/90 flex items-center justify-center z-[9999] backdrop-blur-sm">
        <div className="flex flex-col items-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-4 border-blue-600 mb-4"></div>
            <p className="text-blue-600 font-black uppercase tracking-widest text-xs">Loading Letterhead Preview</p>
        </div>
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
      active_quantity: Number(item.quantity || 0), // Use original quantity for display
      returned_quantity: returnedQty
    };
  }); // Removed .filter((item: any) => item.active_quantity > 0);

  const gstAnalysis = displayItems.reduce((acc: any, item: any) => {
    const rate = Number(item.gst_percentage || 0);
    if (!acc[rate]) {
      acc[rate] = { taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    }
    acc[rate].taxable += Number(item.taxable_value || 0);
    acc[rate].cgst += Number(item.cgst_amount || 0);
    acc[rate].sgst += Number(item.sgst_amount || 0);
    acc[rate].igst += Number(item.igst_amount || 0);
    return acc;
  }, {});

  const trueTotalMrp = displayItems.reduce((sum: number, item: any) => sum + (Number(item.mrp || 0) * Number(item.active_quantity)), 0);
  const totalDiscItems = displayItems.reduce((sum: number, item: any) => sum + (Number(item.discount || 0) * Number(item.active_quantity)), 0);
  const totalQty = displayItems.reduce((sum: number, item: any) => sum + Number(item.active_quantity), 0);
  const storedCharges = Number(invoice.additional_charges_total || 0);

  const totalVoucherDisc = Number(invoice.voucher_discount || 0);
  const totalSpecialDisc = Number(invoice.special_discount || 0);
  const totalLoyaltyDisc = Number(invoice.loyalty_redemption_amount || 0);


  // Billing Rule: Header discounts (Special, Loyalty, Voucher) are prorated into item discounts during save.
  const headerDiscounts = totalSpecialDisc + totalLoyaltyDisc + totalVoucherDisc;
  const finalDiscount = (totalDiscItems > 0.1) ? totalDiscItems : headerDiscounts;

  // NET PAYABLE = Sale Total after discounts (The original bill value)
  const netPayableValue = Math.round(Math.max(0, trueTotalMrp - finalDiscount + storedCharges));

  return createPortal(
    <div className="fixed inset-0 bg-black/60 flex items-start justify-center z-[9999] p-4 pt-10 overflow-auto print:static print:block print:p-0 print:bg-white" id="sales-invoice-letterhead-print-area">
      <div className="relative print:static flex flex-col gap-4 print:gap-0 items-center">
        
        <div className="bg-blue-900 p-2 flex justify-between items-center print:hidden rounded-t-lg shadow-xl w-full max-w-[8.268in]">
          <div className="flex items-center gap-3">
             <div className="bg-white/20 text-white px-2 py-0.5 rounded text-[10px] font-bold">LETTERHEAD MODE</div>
             <p className="text-white font-bold text-xs">INV: {invoice.invoice_number}</p>
          </div>
          <div className="flex gap-2">
            <button onClick={handlePrint} className="px-4 py-1 bg-white text-blue-900 rounded hover:bg-gray-100 flex items-center shadow font-black text-[11px] uppercase transition-all">
              <Printer className="w-3 h-3 mr-2" /> Print
            </button>
            <button onClick={onClose} className="text-white hover:text-red-400 p-1 bg-white/10 rounded transition-colors"><X className="w-5 h-5" /></button>
          </div>
        </div>

        {(() => {
          const pagesCount = Math.ceil(displayItems.length / ITEMS_PER_PAGE) || 1;
          return Array.from({ length: pagesCount }).map((_, pageIndex) => {
            const isLastPage = pageIndex === pagesCount - 1;
            const pageItems = displayItems.slice(pageIndex * ITEMS_PER_PAGE, (pageIndex + 1) * ITEMS_PER_PAGE);

            return (
              <div key={pageIndex} className="bg-white shadow-2xl relative print:shadow-none print:m-0 printable-page" 
                   style={{ width: '8.268in', height: '5.945in', boxSizing: 'border-box', fontFamily: "'Courier New', Courier, monospace", display: 'flex', flexDirection: 'column' }}>
                
                <div style={{ height: '18mm', width: '100%' }}></div> {/* Space for printed header */}

                <div style={{ flex: 1, padding: '1mm 7mm', overflow: 'hidden' }}>
                  <div className="flex justify-between items-end border-b border-black/20 pb-0.5 mb-1">
                    <div className="text-[13px] font-bold">
                      <div>INVOICE: {invoice.invoice_number}</div>
                      <div>DATE:    {new Date(invoice.invoice_date).toLocaleDateString('en-GB')}</div>
                    </div>
                    <div className="text-[13px] text-right font-bold">
                      <div className="uppercase">CUST: {invoice.customer_name || 'CASH SALE'}</div>
                      <div>MOB:  {invoice.customer_mobile || ''}</div>
                    </div>
                  </div>

                  <table className="w-full text-left text-[12px] border-collapse">
                    <thead>
                      <tr className="border-b-[1.5px] border-black uppercase text-[10px] font-black">
                        <th className="py-0.5 w-6 text-center">#</th>
                        <th className="py-0.5">Product Details</th>
                        <th className="py-0.5 w-16 text-center">HSN</th>
                        <th className="py-0.5 w-10 text-center">SM</th>
                        <th className="py-0.5 w-8 text-center">Qty</th>
                        <th className="py-0.5 w-20 text-right">Rate</th>
                        <th className="py-0.5 w-20 text-right">Disc</th>
                        <th className="py-0.5 w-24 text-right underline">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageItems.map((item: any, idx: number) => {
                        const unitPrice = Number(item.mrp || 0) - Number(item.discount || 0);
                        const itemDiscount = Number(item.discount || 0) * item.active_quantity;
                        return (
                          <tr key={idx} className="border-b border-black/5 leading-tight font-bold">
                            <td className="py-0.5 text-center">{pageIndex * ITEMS_PER_PAGE + idx + 1}</td>
                            <td className="py-0.5 uppercase">
                               {item.design_no || ''} - {item.product_item?.product_group?.name || item.product_group_name || 'ITEM'}
                               {item.returned_quantity > 0 && <span className="ml-1 text-[8px] bg-black text-white px-1 font-sans">RTN:{item.returned_quantity}</span>}
                            </td>
                            <td className="py-0.5 text-center">{item.hsn_code || '-'}</td>
                            <td className="py-0.5 text-center">{item.salesman?.salesman_code || '-'}</td>
                            <td className="py-0.5 text-center">{item.active_quantity}</td>
                            <td className="py-0.5 text-right">{Number(item.mrp || 0).toFixed(2)}</td>
                            <td className="py-0.5 text-right">{itemDiscount.toFixed(2)}</td>
                            <td className="py-0.5 text-right">{(unitPrice * item.active_quantity).toFixed(2)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  {isLastPage && (
                    <div className="mt-1 border-t-[1.5px] border-black pt-1">
                      <div className="flex justify-between items-start gap-4">
                        <div className="flex-1">
                          <p className="text-[9px] font-bold uppercase mb-0.5">Rupees In Words:</p>
                          <div className="text-[11px] italic font-bold text-gray-700 leading-tight border-l-2 border-black pl-2 mb-2">
                             {amountToWords(netPayableValue)}
                          </div>
                          
                           <div className="flex gap-2">
                              <div className="flex-1 border border-black p-1 bg-gray-50/50">
                                 <div className="font-bold border-b border-black mb-0.5 text-[10px] uppercase">Payment History & Credits</div>
                                 <table className="w-full text-[9px] leading-tight font-bold">
                                    <tbody>
                                      {(() => {
                                        const receipts = (invoice.receipt_items || []).map((ri: any) => ({ mode: `RCP ${ri.receipt?.receipt_number || ''}`, amount: Number(ri.amount_paid) }));
                                        const coupons = (invoice.coupon_applications || []).map((ca: any) => ({ mode: `Coupon ${ca.coupon?.coupon_no || ''}`, amount: Number(ca.amount_applied) }));
                                        const advances = (invoice.advance_applications || []).map((aa: any) => ({ mode: `Advance`, amount: Number(aa.amount_applied) }));
                                        const notes = (invoice.credit_note_applications || []).map((cna: any) => ({ mode: `Credit Note`, amount: Number(cna.amount_applied) }));
                                        
                                        const rawPayments = typeof invoice.payment_details === 'string' ? JSON.parse(invoice.payment_details || '[]') : (invoice.payment_details || []);
                                        const allBillPayments: { mode: string; amount: number }[] = Array.isArray(rawPayments) 
                                          ? rawPayments 
                                          : Object.entries(rawPayments).filter(([k]) => k !== 'items').map(([k,v]) => ({ mode: k, amount: Number(v) }));

                                        // De-duplicate: if a billing payment_detail looks like a receipt (mode starts with "RCP")
                                        // AND a matching PaymentReceipt already exists in receipt_items, skip the billing entry
                                        // to avoid counting the same money twice.
                                        const receiptNumbers = new Set(
                                          (invoice.receipt_items || []).map((ri: any) => (ri.receipt?.receipt_number || '').trim().toUpperCase())
                                        );
                                        const billPayments = allBillPayments.filter((p: { mode: string; amount: number }) => {
                                          const modeUpper = String(p.mode || '').trim().toUpperCase();
                                          
                                          // Skip modes that are handled by dedicated join tables to avoid double-counting
                                          if (modeUpper.includes('ADVANCE')) return false;
                                          if (modeUpper.includes('COUPON')) return false;
                                          if (modeUpper.includes('CREDIT NOTE')) return false;
                                          if (modeUpper.includes('RETURN')) return false;

                                          // If this billing entry references a receipt number, check if it's already recorded as a PaymentReceipt
                                          if (modeUpper.startsWith('RCP')) {
                                            const parts = modeUpper.split(/\s+/);
                                            const rcpNo = parts.find((part: string) => /^RCP\d/.test(part)) || parts[parts.length - 1];
                                            if (rcpNo && receiptNumbers.has(rcpNo)) return false; 
                                          }
                                          return true;
                                        });

                                         // Only show non-wallet payments in this box (Cash, UPI, Card)
                                         const allPayments = [...billPayments, ...receipts, ...coupons, ...advances, ...notes].filter((p: { mode: string; amount: number }) => p.amount > 0.01);
                                         const totalPaid = allPayments.reduce((s: number, p: { mode: string; amount: number }) => s + p.amount, 0);
                                         
                                         // Final Balance = Sale Value - All Payments - Returns
                                         const calculatedBalance = Math.round(Math.max(0, netPayableValue - totalPaid - returnsTotalFixed));
                                         const adjustmentValue = 0;

                                        return (
                                          <>
                                            {allPayments.map((p, i) => (
                                              <tr key={i} className="uppercase">
                                                <td>{p.mode}:</td>
                                                <td className="text-right">₹{p.amount.toFixed(2)}</td>
                                              </tr>
                                            ))}
                                            {(returnsTotalFixed > 0 || adjustmentValue > 1) && (
                                              <tr className="uppercase text-gray-500 italic">
                                                <td>Returns / Adjustment:</td>
                                                <td className="text-right">-₹{(returnsTotalFixed || adjustmentValue).toFixed(2)}</td>
                                              </tr>
                                            )}
                                            <tr className={`border-t border-black font-black pt-0.5 ${calculatedBalance > 1 ? 'text-red-700' : 'text-black'}`}>
                                              <td>BALANCE:</td>
                                              <td className="text-right">₹{calculatedBalance.toFixed(2)}</td>
                                            </tr>
                                          </>
                                        );
                                      })()}
                                    </tbody>
                                 </table>
                              </div>

                              <div className="flex-1 border border-black p-1 bg-gray-50/50">
                                 <div className="font-bold border-b border-black mb-0.5 text-[10px] uppercase">GST Analysis</div>
                                 <table className="w-full text-[9px] leading-tight font-bold">
                                    <thead>
                                       <tr className="border-b border-black/10 uppercase text-[8px]">
                                          <th className="text-left">Taxable</th>
                                          <th className="text-center">Rate</th>
                                          <th className="text-right">CGST</th>
                                          <th className="text-right">SGST</th>
                                       </tr>
                                    </thead>
                                    <tbody>
                                       {Object.entries(gstAnalysis).map(([rate, data]: [string, any]) => (
                                          <tr key={rate}>
                                             <td>₹{data.taxable.toFixed(2)}</td>
                                             <td className="text-center">{rate}%</td>
                                             <td className="text-right">₹{data.cgst.toFixed(2)}</td>
                                             <td className="text-right">₹{data.sgst.toFixed(2)}</td>
                                          </tr>
                                       ))}
                                    </tbody>
                                 </table>
                              </div>
                           </div>
                        </div>

                        <div className="w-[3.2in]">
                          <table className="w-full text-[12px] font-black border-collapse leading-tight">
                            <tbody>
                              <tr><td className="uppercase text-[10px]">Total Qty:</td><td className="text-right">{totalQty}</td></tr>
                              <tr className="border-b border-black/10">
                                <td className="py-0.5 uppercase text-[10px]">Gross MRP:</td>
                                <td className="text-right py-0.5">₹{trueTotalMrp.toFixed(2)}</td>
                              </tr>
                              {(() => {
                                const headerBundle = (totalVoucherDisc > 0 ? totalVoucherDisc : 0) + totalSpecialDisc + totalLoyaltyDisc;
                                const extraItemDisc = Math.max(0, totalDiscItems - headerBundle);
                                return (
                                  <>
                                    {extraItemDisc > 0.1 && <tr><td className="uppercase text-[10px]">Item Discount:</td><td className="text-right">-₹{extraItemDisc.toFixed(2)}</td></tr>}
                                    {totalVoucherDisc > 0 && <tr><td className="uppercase text-[10px]">Voucher ({invoice.voucher_code}):</td><td className="text-right">-₹{totalVoucherDisc.toFixed(2)}</td></tr>}
                                    {totalLoyaltyDisc > 0 && <tr><td className="uppercase text-[10px]">Loyalty Redeem:</td><td className="text-right">-₹{totalLoyaltyDisc.toFixed(2)}</td></tr>}
                                    {totalSpecialDisc > 0 && <tr><td className="uppercase text-[10px]">Special Disc:</td><td className="text-right">-₹{totalSpecialDisc.toFixed(2)}</td></tr>}
                                  </>
                                );
                              })()}

                              
                              {storedCharges > 0 && <tr><td className="uppercase text-[10px]">Other Charges:</td><td className="text-right">+₹{storedCharges.toFixed(2)}</td></tr>}
                              
                               {/* GST Summary hidden in favor of GST Analysis Table */}

                              <tr className="border-t-2 border-black mt-1">
                                <td className="pt-2 font-black uppercase text-[14px]">NET PAYABLE:</td>
                                <td className="text-right pt-2 text-[20px] font-black">₹{netPayableValue.toLocaleString('en-IN')}</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div style={{ height: '28mm', width: '100%', position: 'relative' }}>
                   <div className="absolute right-4 bottom-2 text-[10px] font-black">Page {pageIndex + 1}/{pagesCount}</div>
                </div>
              </div>
            );
          });
        })()}
      </div>

      <style>{`
        @media print {
          @page { size: 8.268in 5.945in landscape; margin: 0 !important; }
          #root { display: none !important; }
          html, body { margin: 0 !important; padding: 0 !important; }
          #sales-invoice-letterhead-print-area { position: relative !important; display: block !important; visibility: visible !important; width: 100% !important; margin: 0 !important; padding: 0 !important; }
          .printable-page { width: 8.268in !important; height: 5.945in !important; page-break-after: always !important; display: flex !important; flex-direction: column !important; visibility: visible !important; }
        }
      `}</style>
    </div>,
    document.body
  );
}
