import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../lib/supabase';
import { X, Printer } from 'lucide-react';

interface SalesReturnLetterheadPDFProps {
  returnId: string;
  onClose: () => void;
}

const ITEMS_PER_PAGE = 4; // Reduced to ensure totals fit on A5 letterhead (24mm/30mm blank areas)

export default function SalesReturnLetterheadPDF({ returnId, onClose }: SalesReturnLetterheadPDFProps) {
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
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[9999]">
        <div className="bg-white rounded-lg p-8 shadow-xl">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-red-600"></div>
        </div>
      </div>
    );
  }

  if (!returnData) return null;

  const totalAmount = Number(returnData.total_return_amount || 0);
  const totalPages = Math.ceil(items.length / ITEMS_PER_PAGE) || 1;

  return createPortal(
    <div className="fixed inset-0 bg-black/70 flex items-start justify-center z-[9999] p-4 pt-12 overflow-auto print:static print:block print:p-0 print:bg-white" id="sales-return-letterhead-print-area">
      <div className="relative print:static flex flex-col gap-4 print:gap-0 items-center">
        
        {/* UI Controls */}
        <div className="bg-red-800 p-2 flex justify-between items-center print:hidden rounded-t-lg shadow-lg w-full max-w-[8.268in]">
          <div className="flex items-center gap-2">
            <span className="bg-white/20 text-[10px] text-white px-2 py-0.5 rounded font-bold">LETTERHEAD MODE</span>
            <span className="text-white text-xs font-bold uppercase tracking-tight">Credit Note: {returnData.return_number}</span>
          </div>
          <div className="flex gap-2">
            <button onClick={handlePrint} className="px-3 py-1 bg-white text-red-800 rounded hover:bg-gray-100 flex items-center shadow-sm font-bold text-[10px] uppercase">
              <Printer className="w-3 h-3 mr-1.5" />
              Print
            </button>
            <button onClick={onClose} className="text-white hover:text-red-400 p-1 bg-white/10 rounded">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* The Pages */}
        {Array.from({ length: totalPages }).map((_, pageIndex) => {
          const isLastPage = pageIndex === totalPages - 1;
          const pageItems = items.slice(pageIndex * ITEMS_PER_PAGE, (pageIndex + 1) * ITEMS_PER_PAGE);

          return (
            <div 
              key={pageIndex}
              className="bg-white shadow-2xl relative print:shadow-none print:m-0 printable-page" 
              style={{ 
                width: '8.268in', 
                height: '5.945in', 
                boxSizing: 'border-box',
                fontFamily: "'Courier New', Courier, monospace",
                display: 'flex',
                flexDirection: 'column'
              }}
            >
              {/* Header Blank Area (24mm) */}
              <div 
                className="print-header-spacer"
                style={{ height: '24mm', width: '100%' }}
              ></div>

              {/* Content Area (94mm - full space between 24mm top and 30mm bottom) */}
              <div 
                className="print-content-area"
                style={{ 
                  height: '94mm', 
                  width: '100%', 
                  padding: '2mm 5mm',
                  overflow: 'hidden'
                }}
              >
                {/* Return Meta */}
                <div className="flex justify-between items-end mb-4 border-b border-black/10 pb-1 uppercase font-bold text-[12px]">
                   <div>
                     <div>CREDIT NOTE: {returnData.return_number}</div>
                     <div>REF INV: {returnData.invoice_number}</div>
                     <div>DATE: {new Date(returnData.return_date).toLocaleDateString('en-GB')}</div>
                   </div>
                   <div className="text-right">
                     <div>{returnData.customer_name}</div>
                     <div className="text-[10px]">{returnData.customer_mobile || ''}</div>
                   </div>
                </div>

                {/* Items Table */}
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead>
                    <tr className="border-b-2 border-black">
                      <th className="py-1 px-1 w-8">SN</th>
                      
                      <th className="py-1 px-1">ITEM DESCRIPTION</th>
                      <th className="py-1 px-1 w-12">SALESMAN</th>
                      <th className="py-1 px-1 w-10 text-center">QTY</th>
                      <th className="py-1 px-1 w-20 text-right">RATE</th>
                      <th className="py-1 px-1 w-24 text-right">AMOUNT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageItems.map((item, idx) => (
                      <tr key={idx} className="border-b border-black/5">
                        <td className="py-1 px-1">{pageIndex * ITEMS_PER_PAGE + idx + 1}</td>
                        
                        <td className="py-1 px-1 font-bold">
                          {item.product_description || 'Item Return'}
                          {item.reason && <div className="text-[8px] italic font-normal">(Reason: {item.reason})</div>}
                        </td>
                        <td className="py-1 px-1 font-bold">{item.salesman?.salesman_code || '-'}</td>
                        <td className="py-1 px-1 text-center font-bold">{item.quantity}</td>
                        <td className="py-1 px-1 text-right">{(Number(item.return_amount) / (item.quantity || 1)).toFixed(2)}</td>
                        <td className="py-1 px-1 text-right font-bold">{Number(item.return_amount).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Totals Section (Last Page Only) */}
                {isLastPage && (
                  <div className="mt-4 pt-2 border-t-2 border-black">
                    <div className="flex justify-between items-start">
                       <div className="text-[9px] max-w-[2.5in]">
                         <div>RETURN REASON:</div>
                         <div className="text-gray-600 uppercase">{returnData.return_reason}</div>
                       </div>
                         <div className="flex gap-x-8 text-[11px]">
                          <div className="text-right space-y-0.5">
                            <div>SUBTOTAL:</div>
                            {Number(returnData.additional_charges_total_returned) > 0 && <div>ADDL CHARGES:</div>}
                            <div>TAX (INC):</div>
                            <div className="font-bold border-t border-black mt-1">TOTAL CREDIT:</div>
                          </div>
                          <div className="text-right space-y-0.5 min-w-[1in]">
                            <div>{(totalAmount - Number(returnData.additional_charges_total_returned || 0)).toFixed(2)}</div>
                            {Number(returnData.additional_charges_total_returned) > 0 && <div>{Number(returnData.additional_charges_total_returned).toFixed(2)}</div>}
                            <div>{(
                              Number(returnData.additional_charges_gst_returned || 0) + 
                              Number(returnData.cgst_amount || 0) + 
                              Number(returnData.sgst_amount || 0) + 
                              Number(returnData.igst_amount || 0)
                            ).toFixed(2)}</div>
                            <div className="font-bold border-t border-black mt-1">{(Number(totalAmount) || 0).toFixed(2)}</div>
                          </div>
                        </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Footer Blank Area (30mm) */}
              <div 
                className="print-footer-spacer"
                style={{ height: '30mm', width: '100%' }}
              ></div>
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

          #sales-return-letterhead-print-area {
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
            padding: 0 !important;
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
        }
      `}</style>
    </div>,
    document.body
  );
}
