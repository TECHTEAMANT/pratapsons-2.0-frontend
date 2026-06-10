import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../lib/supabase';
import { X, Printer } from 'lucide-react';

interface SalesReturnInvoicePDFProps {
  returnId: string;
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

const ITEMS_PER_PAGE = 4; // Reduced from 5 to ensure totals fit on A5 letterhead

export default function SalesReturnInvoicePDF({ returnId, onClose }: SalesReturnInvoicePDFProps) {
  const [returnData, setReturnData] = useState<any>(null);
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadReturnData();
  }, [returnId]);

  const loadReturnData = async () => {
    try {
      const [returnRes, itemsRes] = await Promise.all([
        supabase
          .from('sales_returns')
          .select(`
            *,
            created_by_user:users!sales_returns_created_by_fkey(name),
            salesman:salesmen(name, salesman_code)
          `)
          .eq('id', returnId)
          .single(),
        supabase
          .from('sales_return_items')
          .select(`
            *,
            salesman:salesmen(name, salesman_code)
          `)
          .eq('return_id', returnId)
          .order('created_at')
      ]);

      if (returnRes.error) throw returnRes.error;
      if (itemsRes.error) throw itemsRes.error;

      setReturnData(returnRes.data);
      setItems(itemsRes.data);
    } catch (err: any) {
      console.error('Error loading sales return data:', err);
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
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-red-600"></div>
        </div>
      </div>
    );
  }

  if (!returnData) return null;

  const totalAmount = Number(returnData.total_return_amount || 0);
  const totalPages = Math.ceil(items.length / ITEMS_PER_PAGE) || 1;

  return createPortal(
    <div className="fixed inset-0 bg-black/70 flex items-start justify-center z-[9999] p-4 pt-12 overflow-auto print:static print:block print:p-0 print:bg-white" id="sales-return-print-area">
      <div className="relative print:static flex flex-col gap-8 print:gap-0 items-center">
        
        <div className="bg-red-800 p-2 flex justify-between items-center print:hidden rounded-t-lg shadow-lg w-full mb-0 border-b border-white/10" 
             style={{ width: '8.268in' }}>
          <div className="flex items-center gap-2">
            <span className="bg-white/10 text-[10px] text-white/70 px-2 py-0.5 rounded font-mono font-bold tracking-tight">8.268" × 5.945" A5L</span>
            <h3 className="text-xs font-bold text-white uppercase tracking-widest">Sales Return Preview ({totalPages} {totalPages > 1 ? 'Pages' : 'Page'})</h3>
          </div>
          <div className="flex gap-2">
            <button onClick={handlePrint} className="px-3 py-1 bg-white text-red-800 rounded hover:bg-gray-100 flex items-center shadow-sm font-bold text-[10px] transition-all uppercase">
              <Printer className="w-3 h-3 mr-1.5" />
              Print Credit Note
            </button>
            <button onClick={onClose} className="text-white hover:text-red-400 transition p-1 bg-white/10 rounded">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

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
                <div className="flex justify-between items-start mb-1">
                  <div className="flex-1 text-center">
                    <p className="text-red-600 text-[16px] font-bold tracking-widest uppercase">Credit Note</p>
                  </div>
                </div>

                <div className="flex justify-between items-end text-[10px] mb-1 px-1 font-sans border-b border-gray-100 pb-1">
                  <div className="space-y-0.5">
                      <div className="flex h-3.5 items-center"><span className="text-gray-400 font-bold uppercase text-[7px] w-16 text-right mr-3">RETURN NO:</span> <span className="font-bold text-red-600">{returnData.return_number}</span></div>
                      <div className="flex h-3.5 items-center"><span className="text-gray-400 font-bold uppercase text-[7px] w-16 text-right mr-3">REF INV NO:</span> <span className="font-bold">{returnData.invoice_number}</span></div>
                      <div className="flex h-3.5 items-center"><span className="text-gray-400 font-bold uppercase text-[7px] w-16 text-right mr-3">DATE:</span> <span className="font-bold">{new Date(returnData.return_date).toLocaleDateString('en-GB')}</span></div>
                  </div>
                    <div className="text-right space-y-0.5 flex flex-col items-end">
                      <div className="flex h-3.5 items-center"><span className="text-gray-400 font-bold uppercase text-[7px] mr-3">CUSTOMER:</span> <span className="font-bold">{returnData.customer_name}</span></div>
                      {returnData.customer_mobile && <div className="flex h-3.5 items-center"><span className="text-gray-400 font-bold uppercase text-[7px] mr-3">MOBILE:</span> <span className="font-bold tracking-widest">{returnData.customer_mobile}</span></div>}
                      <div className="flex h-3.5 items-center"><span className="text-gray-400 font-bold uppercase text-[7px] mr-3">SALESMAN:</span> <span className="font-bold">{returnData.salesman?.salesman_code || '-'}</span></div>
                      <div className="flex h-3.5 items-center"><span className="text-gray-400 font-bold uppercase text-[7px] mr-3">CREDIT NOTE:</span> <span className="font-bold">{returnData.credit_note_number || '-'}</span></div>
                  </div>
                </div>

                <table className="w-full text-left text-[9px] border-collapse font-sans mb-1">
                  <thead>
                    <tr className="bg-red-50 border-y border-red-200">
                      <th className="py-1 px-2 w-8 text-red-800 font-bold uppercase text-[7.5px]">SN</th>
                      <th className="py-1 px-2 text-left text-red-800 font-bold uppercase text-[7.5px]">Item Description</th>
                      <th className="py-1 px-2 text-left text-red-800 font-bold uppercase text-[7.5px]">Barcode</th>
                      <th className="py-1 px-2 text-center w-14 text-red-800 font-bold uppercase text-[7.5px]">Qty</th>
                      <th className="py-1 px-2 text-left w-24 text-red-800 font-bold uppercase text-[7.5px]">Salesman</th>
                      <th className="py-1 px-2 text-right w-22 text-red-800 font-bold uppercase text-[7.5px]">Rate</th>
                      <th className="py-1 px-2 text-right w-24 text-red-800 font-bold uppercase text-[7.5px]">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {pageItems.map((item, idx) => (
                      <tr key={idx} className="border-b border-gray-50/50">
                        <td className="py-1 px-2 text-gray-400">{pageIndex * ITEMS_PER_PAGE + idx + 1}</td>
                        <td className="py-1 px-2">
                           <span className="text-gray-800 font-semibold uppercase text-[8.5px]">
                             {item.product_description || 'Item Return'}
                           </span>
                           {item.reason && <p className="text-[6.5px] text-red-500 italic">Reason: {item.reason}</p>}
                        </td>
                        <td className="py-1 px-2 text-[8px] font-mono">{item.barcode_8digit}</td>
                        <td className="py-1 px-2 text-center font-bold text-gray-800">{item.quantity}</td>
                        <td className="py-1 px-2 text-left text-gray-600 text-[8px] font-bold">
                          {item.salesman?.salesman_code || returnData.salesman?.salesman_code || '-'}
                        </td>
                        <td className="py-1 px-2 text-right text-gray-600">{Number(item.return_amount / item.quantity || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                        <td className="py-1 px-2 text-right font-bold text-gray-900">{Number(item.return_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                      </tr>
                    ))}
                    {pageItems.length < ITEMS_PER_PAGE && Array.from({ length: ITEMS_PER_PAGE - pageItems.length }).map((_, i) => (
                      <tr key={`empty-${i}`} className="h-8">
                        <td colSpan={6}></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Flexible spacer to push footer to bottom on last page or keep layout consistent */}
              <div className="flex-1"></div>

              {isLastPage ? (
                <div className="w-full font-sans">
                  <div className="flex justify-between items-start pt-1 mb-1 border-t border-gray-100">
                    <div className="flex-1 pr-6">
                      <p className="text-[6.5px] text-gray-400 font-bold uppercase mb-0.5">Amount In Words</p>
                      <div className="text-[8px] italic font-semibold text-gray-600 leading-tight">{amountToWords(totalAmount)}</div>
                      <div className="mt-4 p-2 bg-red-50 border border-red-100 rounded text-[8px]">
                        <p className="font-bold text-red-800 uppercase text-[7px]">Return Reason:</p>
                        <p className="text-gray-700">{returnData.return_reason}</p>
                      </div>
                    </div>
                    <div className="w-44 space-y-0.5 text-[8.5px] text-gray-700">
                      <div className="flex justify-between"><span>Sub Total:</span> <span>₹{(items.reduce((sum, i) => sum + Number(i.return_amount || 0), 0) - items.reduce((sum, i) => sum + Number(i.gst_amount || 0), 0)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span></div>
                      <div className="flex justify-between"><span>Tax (Included):</span> <span>₹{items.reduce((sum, i) => sum + Number(i.gst_amount || 0), 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span></div>
                      <div className="flex justify-between items-center border-t border-gray-300 pt-0.5 mt-0.5">
                        <span className="font-bold text-[9px] text-red-800 uppercase">Total Credit</span>
                        <span className="font-black text-[12px] text-red-800">₹{totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex border border-gray-400 p-0 items-stretch overflow-hidden min-h-[0.7in]">
                    <div className="flex-1 p-1 bg-white border-r border-gray-400">
                        <p className="text-[8px] font-bold text-gray-900 border-b border-gray-200 inline-block mb-1">NOTES</p>
                        <ul className="text-[6.5px] space-y-0 list-disc pl-3 text-gray-600 font-medium leading-tight">
                          <li>This credit note can be used against future purchases.</li>
                          <li>Valid for 90 days from the date of issue.</li>
                          <li>Original credit note must be produced at the time of redemption.</li>
                        </ul>
                    </div>
                    <div className="w-52 bg-white p-1 text-right flex flex-col justify-between">
                        <div>
                          <p className="text-[9px] font-bold text-gray-900 leading-none">FOR PRATAPSONS HERITAGE 1954</p>
                        </div>
                        <div className="mt-2 pt-1 flex justify-center border-t border-gray-100">
                          <p className="text-[7.5px] font-bold text-gray-300 uppercase tracking-widest">Authorized Signatory</p>
                        </div>
                    </div>
                  </div>

                  <div className="mt-1 text-center border-t border-gray-50 pt-1">
                    <p className="text-[8.5px] font-bold text-gray-700 tracking-tight leading-none">Showroom: J-54 Krishna Marg, Prithvi Raj Road, Near Hotel Park Prime, C-Scheme, Jaipur - 302001</p>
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
          
          /* DEFINITIVE FIX: Delete the entire app from layout during print */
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

          #sales-return-print-area {
            position: relative !important; /* Switch to relative to allow multi-page pagination */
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
