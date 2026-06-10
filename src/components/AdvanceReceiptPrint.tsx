import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../lib/supabase';
import { X, Printer } from 'lucide-react';

interface AdvanceReceiptPrintProps {
  advanceId: string;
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

export default function AdvanceReceiptPrint({ advanceId, onClose }: AdvanceReceiptPrintProps) {
  const [advance, setAdvance] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadAdvanceData();
  }, [advanceId]);

  const loadAdvanceData = async () => {
    try {
      const { data, error } = await supabase
        .from('sales_order_advances')
        .select('*, salesOrder:sales_orders(*, customer:customers(*), salesman:salesmen!salesman_id(name, salesman_code))')
        .eq('id', advanceId)
        .single();

      if (error) throw error;

      // Also check for linked invoice
      if (data?.sales_order_id) {
        const { data: invData } = await supabase.from('sales_invoices').select('invoice_number').eq('sales_order_id', data.sales_order_id).maybeSingle();
        if (invData && data.salesOrder) {
          data.salesOrder.linked_invoice_number = invData.invoice_number;
        }
      }

      setAdvance(data);
    } catch (err: any) {
      console.error('Error loading advance:', err);
    } finally {
      setLoading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading || !advance) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
        <div className="bg-white rounded-lg p-8">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      </div>
    );
  }

  const customer = advance.salesOrder?.customer;
  const order = advance.salesOrder;

  return createPortal(
    <div className="fixed inset-0 bg-black/70 flex items-start justify-center z-[9999] p-4 pt-12 overflow-auto print:static print:block print:p-0 print:bg-white" id="advance-print-area">
      <div className="relative print:static flex flex-col gap-8 print:gap-0 items-center">
        
        {/* Control Header */}
        <div className="bg-[#1e40af] p-2 flex justify-between items-center print:hidden rounded-t-lg shadow-lg w-full mb-0" 
             style={{ width: '8.268in' }}>
          <div className="flex items-center gap-2">
            <span className="bg-white/20 text-[10px] text-white px-2 py-0.5 rounded font-mono font-bold">A5L Letterhead</span>
            <h3 className="text-xs font-bold text-white uppercase tracking-widest">Advance Receipt Preview</h3>
          </div>
          <div className="flex gap-2">
            <button onClick={handlePrint} className="px-3 py-1 bg-white text-[#1e40af] rounded hover:bg-gray-100 flex items-center shadow-sm font-bold text-[10px] uppercase transition-all">
              <Printer className="w-3 h-3 mr-1.5" />
              Print Receipt
            </button>
            <button onClick={onClose} className="text-white hover:text-red-400 transition p-1 bg-white/10 rounded">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Receipt Page */}
        <div 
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
            fontSize: '10px'
          }}
        >
          {/* Top Title/Doc Info */}
          <div className="flex justify-between items-start mb-4">
            <div className="w-1/3">
               <h2 className="text-sm font-black text-gray-900 border-b border-gray-900 inline-block mb-1 font-sans">ADVANCE RECEIPT</h2>
            </div>
            <div className="w-2/3 text-right font-bold space-y-1">
              <div className="flex justify-end gap-2 text-[9px]">
                <span className="text-gray-500 uppercase">Order No :</span>
                <span className="font-black">{order?.order_number}</span>
              </div>
              <div className="flex justify-end gap-2 text-[9px]">
                <span className="text-gray-500 uppercase">Receipt No :</span>
                <span className="font-black">{advance?.receipt_number || order?.order_number?.replace('SO', 'SOA') || 'Pending'}</span>
              </div>
              {order?.linked_invoice_number && (
                <div className="flex justify-end gap-2 text-[9px]">
                  <span className="text-gray-500 uppercase">Invoice No :</span>
                  <span className="font-black">{order.linked_invoice_number}</span>
                </div>
              )}
              <div className="flex justify-end gap-2 text-[9px]">
                <span className="text-gray-500 uppercase">Salesman :</span>
                <span className="font-black">{order?.salesman?.salesman_code || (order?.salesman?.name ? order?.salesman.name : '-')}</span>
              </div>
              <div className="flex justify-end gap-2 text-[9px]">
                <span className="text-gray-500 uppercase">Receipt Date :</span>
                <span className="font-black">{new Date(advance.created_at).toLocaleDateString('en-GB')}</span>
              </div>
            </div>
          </div>

          {/* Customer Details */}
          <div className="bg-gray-50 p-3 rounded-lg border border-gray-100 mb-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-[7px] text-gray-400 uppercase font-bold mb-0.5">Received From</p>
                <p className="text-[11px] font-black uppercase text-blue-900">{customer?.name || 'Valued Customer'}</p>
                <p className="text-[9px] font-bold text-gray-600">{customer?.mobile}</p>
              </div>
              <div className="text-right">
                <p className="text-[7px] text-gray-400 uppercase font-bold mb-0.5">Payment Mode</p>
                <p className="text-[10px] font-black uppercase text-gray-800">{advance.payment_mode || 'CASH'}</p>
                {advance.reference_number && (
                   <p className="text-[8px] font-mono text-gray-500">Ref: {advance.reference_number}</p>
                )}
              </div>
            </div>
          </div>

          {/* Amount Box */}
          <div className="border-t-2 border-b-2 border-gray-900 py-4 mb-4 flex justify-between items-center bg-blue-50/30 px-4">
            <div className="space-y-1">
              <p className="text-[7px] text-gray-400 uppercase font-bold">Sum of Rupees</p>
              <p className="text-[11px] font-black italic text-gray-800">
                {amountToWords(Number(advance.amount))}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[7px] text-gray-400 uppercase font-bold mb-1">Amount Received</p>
              <p className="text-[24px] font-black text-blue-800 tracking-tighter">
                ₹{Number(advance.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </p>
            </div>
          </div>

          {/* Purpose/Notes */}
          <div className="flex-1 space-y-4">
             <div>
                <p className="text-[7px] text-gray-400 uppercase font-bold mb-1">Purpose of Advance</p>
                <p className="text-[10px] leading-relaxed text-gray-700 italic">
                  Being advance received against order for ladies garments. 
                  {advance.notes && <span className="ml-1 text-gray-900 not-italic font-bold">[{advance.notes}]</span>}
                </p>
             </div>
             
             <div className="grid grid-cols-2 gap-8 pt-4">
                <div className="border border-dashed border-gray-300 p-2 rounded text-[8px] text-gray-500">
                  <p className="font-bold border-b pb-1 mb-1 text-gray-600 uppercase text-[7px]">Terms & Conditions</p>
                  <ul className="list-disc ml-3 space-y-0.5">
                    <li>This is an advance receipt for future billing.</li>
                    <li>Balance payment is due at the time of delivery.</li>
                    <li>Order status: <span className="font-bold uppercase">{order?.status}</span></li>
                  </ul>
                </div>
                <div className="flex flex-col justify-end items-end">
                   <div className="text-right">
                      <p className="text-[8px] font-black uppercase text-gray-900 mb-6">FOR PRATAPSONS HERITAGE 1954</p>
                      <div className="w-32 border-t border-gray-400 mb-0.5"></div>
                      <p className="text-[7px] font-bold uppercase text-gray-500">Authorized Signatory</p>
                   </div>
                </div>
             </div>
          </div>

          {/* Bottom Bank Box */}
          <div className="mt-4 pt-2 border-t border-gray-100 flex justify-between items-end">
             <div className="text-[6px] text-gray-400 font-mono">
                GENERATED VIA INVENTO ERP • {new Date().toLocaleString()}
             </div>
             <div className="text-center">
                <div className="w-20 border-t border-gray-300 mb-0.5"></div>
                <p className="text-[6px] font-bold uppercase text-gray-400">Customer Copy</p>
             </div>
          </div>

        </div>
      </div>

      <style>{`
        @media print {
          @page {
             size: 8.268in 5.945in landscape;
             margin: 0 !important;
          }
          #root { display: none !important; }
          html, body { background: white !important; margin: 0 !important; padding: 0 !important; }
          #advance-print-area {
            position: relative !important;
            width: 8.268in !important;
            display: block !important;
            visibility: visible !important;
          }
          .printable-page {
            width: 8.268in !important;
            height: 5.945in !important;
            margin: 0 !important;
            padding: 24mm 0.35in 30mm 0.35in !important;
            box-sizing: border-box !important;
            visibility: visible !important;
            display: flex !important;
            flex-direction: column !important;
          }
          .print\\:hidden, button { display: none !important; }
        }
      `}</style>
    </div>,
    document.body
  );
}
