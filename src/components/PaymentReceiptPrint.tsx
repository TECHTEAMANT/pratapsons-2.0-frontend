import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../lib/supabase';
import { X, Printer } from 'lucide-react';

interface PaymentReceiptPrintProps {
  receiptId: string;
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

export default function PaymentReceiptPrint({ receiptId, onClose }: PaymentReceiptPrintProps) {
  const [receipt, setReceipt] = useState<any>(null);
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadReceiptData();
  }, [receiptId]);

  const loadReceiptData = async () => {
    try {
      const { data: receiptData, error: receiptError } = await supabase
        .from('payment_receipts')
        .select('*')
        .eq('id', receiptId)
        .single();

      if (receiptError) throw receiptError;

      // The backend's findOne for payment_receipts already returns relations: ['items', 'items.invoice']
      // So we can just use receiptData.items directly.
      // Fetch customer live GSTIN as fallback if historical is missing
      if (receiptData && !receiptData.customer_gstin && receiptData.customer_mobile) {
        const { data: custData } = await supabase
          .from('customers')
          .select('gstin')
          .eq('mobile', receiptData.customer_mobile)
          .maybeSingle();
        if (custData && custData.gstin) {
          receiptData.customer_gstin = custData.gstin;
        }
      }

      setReceipt(receiptData);
      setItems(receiptData?.items || []);
    } catch (err: any) {
      console.error('Error loading receipt:', err);
    } finally {
      setLoading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading || !receipt) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
        <div className="bg-white rounded-lg p-8">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      </div>
    );
  }

  const paymentModesStr = (receipt.payment_details || [])
    .map((pd: any) => `${pd.mode}${pd.reference ? ` (${pd.reference})` : ''}`)
    .join(' / ');

  return createPortal(
    <div className="fixed inset-0 bg-black/70 flex items-start justify-center z-[9999] p-4 pt-12 overflow-auto print:static print:block print:p-0 print:bg-white" id="receipt-print-area">
      <div className="relative print:static flex flex-col gap-8 print:gap-0 items-center">
        
        {/* Control Header */}
        <div className="bg-[#6b2c21] p-2 flex justify-between items-center print:hidden rounded-t-lg shadow-lg w-full mb-0" 
             style={{ width: '8.268in' }}>
          <div className="flex items-center gap-2">
            <span className="bg-white/20 text-[10px] text-white px-2 py-0.5 rounded font-mono font-bold">A5L Letterhead</span>
            <h3 className="text-xs font-bold text-white uppercase tracking-widest">Receipt Voucher Preview</h3>
          </div>
          <div className="flex gap-2">
            <button onClick={handlePrint} className="px-3 py-1 bg-white text-[#6b2c21] rounded hover:bg-gray-100 flex items-center shadow-sm font-bold text-[10px] uppercase transition-all">
              <Printer className="w-3 h-3 mr-1.5" />
              Print Voucher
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
          <div className="flex justify-between items-start mb-2">
            <div className="w-1/3">
               <h2 className="text-sm font-black text-gray-900 border-b border-gray-900 inline-block mb-1">Receipt Voucher</h2>
            </div>
            <div className="w-2/3 text-right font-bold space-y-1">
              <div className="flex justify-end gap-2">
                <span className="text-gray-500 uppercase text-[8px]">Voucher No :</span>
                <span>{receipt.receipt_number}</span>
              </div>
              <div className="flex justify-end gap-2">
                <span className="text-gray-500 uppercase text-[8px]">Date :</span>
                <span>{new Date(receipt.receipt_date).toLocaleDateString('en-GB')}</span>
              </div>
            </div>
          </div>

          {/* Particulars Header */}
          <div className="border-y border-gray-800 py-1 mb-2">
            <span className="font-black uppercase tracking-widest text-[9px]">Particulars</span>
          </div>

          {/* Account/Customer */}
          <div className="flex gap-2 mb-1">
            <span className="font-bold uppercase text-[8px] w-14">Account :</span>
            <div className="flex-1 font-black text-[10px] uppercase underline decoration-dotted underline-offset-1">
              {receipt.customer_name} {receipt.customer_mobile ? `(${receipt.customer_mobile})` : ''}
              {receipt.customer_gstin && <span className="ml-2 font-bold">[GSTN: {receipt.customer_gstin}]</span>}
            </div>
          </div>

          {/* Items Table (Against Ref) */}
          <div className="overflow-hidden min-h-[0.5in]">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-gray-200 text-[8px] uppercase font-bold text-gray-500">
                  <th className="py-1 w-1/2">Against Reference</th>
                  <th className="py-1 text-center">Inv Date</th>
                  <th className="py-1 text-right">Amount (Cr)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {items.map((item, idx) => (
                  <tr key={idx} className="text-[9px]">
                    <td className="py-0.5 font-bold italic text-gray-700">Agst Ref <span className="ml-2 font-black not-italic text-gray-900">{item.invoice?.invoice_number}</span></td>
                    <td className="py-0.5 text-center text-gray-600 font-bold">{item.invoice?.invoice_date ? new Date(item.invoice.invoice_date).toLocaleDateString('en-GB') : '-'}</td>
                    <td className="py-0.5 text-right font-black">₹{Number(item.amount_paid).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                  </tr>
                ))}
                {items.length === 0 && (
                   <tr>
                    <td className="py-0.5 font-bold italic text-gray-700">On Account</td>
                    <td className="py-0.5 text-center">-</td>
                    <td className="py-0.5 text-right font-black">₹{Number(receipt.amount_received).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Bottom Info Section */}
          <div className="grid grid-cols-12 gap-4 mt-1">
            {/* Left Col: Through and Notes */}
            <div className="col-span-8 space-y-1">
              <div className="flex gap-2 items-start">
                <span className="font-bold uppercase text-[7px] w-14 pt-1">Through :</span>
                <span className="flex-1 font-black text-gray-800 uppercase text-[9px]">{paymentModesStr || 'CASH'}</span>
              </div>
              <div className="flex gap-2 items-start">
                <span className="font-bold uppercase text-[7px] w-14 pt-1 tracking-tighter">On Account Of :</span>
                <span className="flex-1 text-[8px] text-gray-600 lowercase first-letter:uppercase leading-tight italic">
                  Payment received against {items.length} invoice(s). {receipt.notes || ''}
                </span>
              </div>
              
              <div className="pt-1">
                 <p className="text-[6px] text-gray-400 font-bold uppercase mb-0.5">Amount (in words)</p>
                 <p className="text-[9px] font-black italic bg-gray-50 px-2 py-0.5 border-l-2 border-gray-300">
                    {amountToWords(receipt.amount_received)}
                 </p>
              </div>
            </div>

            {/* Right Col: Grand Total */}
            <div className="col-span-4 text-right flex flex-col justify-end">
              <div className="border-y border-gray-900 py-1">
                 <span className="text-[20px] font-black tracking-tighter text-[#6b2c21]">
                  ₹{Number(receipt.amount_received).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                 </span>
              </div>
            </div>
          </div>

          {/* Footer Blocks (Signatories & Bank) */}
          <div className="mt-2 grid grid-cols-12 gap-0 border-t border-gray-200 pt-2">
             {/* Bank Box */}
             <div className="col-span-3 border-r border-gray-200 pr-2">
                <div className="border border-gray-200 p-1 text-[6px] font-sans font-bold leading-tight text-gray-500 uppercase">
                  <p className="text-[7px] text-gray-700 mb-0.5 border-b pb-0.5">Bank Details</p>
                  <p>A/c Name: PRATAPSONS TEXTILES PVT LTD</p>
                  <p>A/c No: 777705353145</p>
                  <p>Bank: ICICI Bank, JLN Marg, Jaipur</p>
                  <p>IFSC: ICIC0006734 • PAN: AAKCC05356M</p>
                </div>
             </div>

             {/* Signatories */}
             <div className="col-span-9 flex justify-between items-end pl-4 pb-2">
                <div className="text-center">
                  <div className="w-24 border-t border-gray-400 mb-1"></div>
                  <p className="text-[7px] font-bold uppercase text-gray-500">Receiver's Signature</p>
                </div>
                <div className="text-center">
                  <div className="w-24 border-t border-gray-400 mb-1"></div>
                  <p className="text-[7px] font-bold uppercase text-gray-500">Prepared by</p>
                </div>
                <div className="text-right">
                  <p className="text-[7px] font-black uppercase text-gray-900 mb-3">FOR PRATAPSONS HERITAGE 1954</p>
                  <div className="w-32 ml-auto border-t border-gray-400 mb-0.5"></div>
                  <p className="text-[6.5px] font-bold uppercase text-gray-500">Authorized Signatory</p>
                </div>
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
          #receipt-print-area {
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
