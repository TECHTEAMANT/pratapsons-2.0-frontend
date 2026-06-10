import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../lib/supabase';
import { X, Printer, Trash2, Loader, AlertCircle } from 'lucide-react';

interface PurchaseReturnInvoicePDFProps {
  returnId: string;
  onClose: () => void;
  onDelete: (returnId: string, items: any[], onClose: () => void) => Promise<void>;
  cancelling: boolean;
  error: string;
}

export default function PurchaseReturnInvoicePDF({ returnId, onClose, onDelete, cancelling, error }: PurchaseReturnInvoicePDFProps) {
  const [returnRecord, setReturnRecord] = useState<any>(null);
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadReturnData();
  }, [returnId]);

  const loadReturnData = async () => {
    try {
      const [returnRes, itemsRes] = await Promise.all([
        supabase
          .from('purchase_returns')
          .select(`
            *,
            vendor:vendors (*),
            original_po:purchase_orders (po_number, invoice_number),
            created_by_user:users(name)
          `)
          .eq('id', returnId)
          .single(),
        supabase
          .from('purchase_return_items')
          .select(`
            *,
            item:barcode_batches (
              design_no,
              product_group:product_groups (name),
              color:colors (name),
              size:sizes (name)
            )
          `)
          .eq('return_id', returnId)
      ]);

      if (returnRes.error) throw returnRes.error;
      if (itemsRes.error) throw itemsRes.error;

      setReturnRecord(returnRes.data);
      setItems(itemsRes.data);
    } catch (err: any) {
      console.error('Error loading purchase return:', err);
    } finally {
      setLoading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  // Calculate totals and analysis
  const totalQty = items.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0);
  const qtyAnalysis = items.reduce((acc: Record<string, number>, item) => {
    const group = item.item?.product_group?.name || 'Uncategorized';
    acc[group] = (acc[group] || 0) + (Number(item.quantity) || 1);
    return acc;
  }, {});

  if (loading) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
        <div className="bg-white rounded-lg p-8">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-red-600"></div>
        </div>
      </div>
    );
  }

  if (!returnRecord) {
    return null;
  }

  return createPortal(
    <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4" id="purchase-return-print-area">
      <div className="bg-white w-full max-w-4xl max-h-[95vh] shadow-2xl rounded-xl overflow-hidden flex flex-col relative print:max-h-none print:max-w-none print:shadow-none print:rounded-none">
        {/* Non-printable header with controls - Persistent at the top */}
        <div className="flex-none bg-gray-900 p-3 flex justify-between items-center print:hidden border-b border-gray-800">
          <h3 className="text-[19px] font-bold text-white uppercase tracking-wider">Return Invoice Preview</h3>
          <div className="flex gap-3">
            {returnRecord.status?.toLowerCase() !== 'cancelled' && (
              <button
                onClick={() => onDelete(returnId, items, onClose)}
                disabled={cancelling}
                className="px-3 py-1.5 bg-red-600 text-white rounded hover:bg-red-700 flex items-center text-[17px] font-bold transition-all disabled:bg-gray-700"
              >
                {cancelling ? (
                  <Loader className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                )}
                Delete Return
              </button>
            )}
            <button
              onClick={handlePrint}
              className="px-3 py-1.5 bg-gray-700 text-white rounded hover:bg-gray-600 flex items-center text-[17px] font-bold transition-all"
            >
              <Printer className="w-3.5 h-3.5 mr-1.5" />
              Print
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-gray-400 hover:text-white transition-colors"
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Printable invoice content */}
        <div className="flex-1 overflow-y-auto p-8 text-[19px] bg-white print:p-0 print:overflow-visible print:block" id="printable-invoice">
          {error && (
            <div className="mb-4 bg-red-50 text-red-600 p-4 rounded-lg flex items-center text-[21px] print:hidden">
              <AlertCircle className="w-5 h-5 mr-2" />
              {error}
            </div>
          )}
          {/* Header */}
          <div className="flex justify-between items-start border-b-2 border-gray-800 pb-4 mb-4">
            <div>
              <h1 className="text-[29px] font-black text-red-600 uppercase tracking-tighter leading-none mb-1">JANNKI FASHION AND RETAIL PRIVATE LIMITED</h1>
              <p className="text-[15px] text-gray-600 uppercase">P.NO.21 AND 22 VIDYUT ABHIYANTA YOJNA MALVIYAA NAGAR, Jaipur, Rajasthan</p>
              <p className="text-[15px] text-gray-600 uppercase">GSTIN - 08AAHCJ1262F1ZQ</p>
            </div>
            <div className="text-right">
              <h2 className="text-[25px] font-bold text-gray-800 uppercase mb-0.5 leading-none">Delivery Challan</h2>
              <p className="text-[21px] font-mono font-bold text-red-600">{returnRecord.return_number}</p>
            </div>
          </div>

          {/* Vendor and Return Details */}
          <div className="grid grid-cols-2 gap-4 mb-4">
            <div className="bg-gray-50 p-2.5 rounded-lg border border-gray-200">
              <h3 className="text-[15px] font-bold text-gray-400 uppercase tracking-widest mb-1.5 border-b pb-1">Vendor Details</h3>
              <p className="font-bold text-[19px] text-gray-800">{returnRecord.vendor?.name}</p>
              <p className="text-gray-600 text-[15px]">Code: {returnRecord.vendor?.vendor_code}</p>
              {returnRecord.vendor?.address && <p className="text-gray-600 text-[15px] mt-0.5 line-clamp-1">{returnRecord.vendor?.address}</p>}
              {returnRecord.vendor?.gstin && <p className="text-gray-600 text-[15px] font-mono mt-0.5">GSTIN: {returnRecord.vendor?.gstin}</p>}
            </div>
            <div className="bg-gray-50 p-2.5 rounded-lg border border-gray-200">
              <h3 className="text-[15px] font-bold text-gray-400 uppercase tracking-widest mb-1.5 border-b pb-1">Return Information</h3>
              <div className="space-y-0.5 text-[15px]">
                <div className="flex justify-between">
                  <span className="text-gray-500">Date:</span>
                  <span className="font-medium">{new Date(returnRecord.return_date).toLocaleDateString()}</span>
                </div>
                {returnRecord.original_po && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Original Invoice:</span>
                    <span className="font-medium">{returnRecord.original_po.invoice_number || returnRecord.original_po.po_number}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-gray-500">GST Type:</span>
                  <span className="font-medium">{returnRecord.gst_type}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Status:</span>
                  <span className={`font-bold uppercase italic ${
                    returnRecord.status?.toLowerCase() === 'cancelled' ? 'text-red-600' : 'text-green-600'
                  }`}>
                    {returnRecord.status}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Items Table */}
          <table className="w-full text-[19px] mb-4 border-collapse">
            <thead>
              <tr className="bg-gray-800 text-white">
                <th className="text-left p-2 rounded-tl-lg text-[15px]">#</th>
                <th className="text-left p-2 text-[15px]">Item Details</th>
                <th className="text-left p-2 text-[15px]">HSN</th>
                <th className="text-center p-2 text-[15px]">GST %</th>
                <th className="text-center p-2 text-[15px]">Qty</th>
                <th className="text-left p-2 text-[15px]">Condition</th>
                <th className="text-left p-2 text-[15px]">Reason</th>
                <th className="text-right p-2 text-[15px]">Disc</th>
                <th className="text-right p-2 rounded-tr-lg text-[15px]">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 border-x border-b border-gray-200">
              {items.map((item, idx) => (
                <tr key={idx} className="hover:bg-gray-50 transition-colors">
                  <td className="p-2 text-gray-500 font-mono text-[15px]">{idx + 1}</td>
                  <td className="p-2">
                    <div className="font-bold text-gray-800 text-[15px] leading-tight">{item.item?.design_no}</div>
                    <div className="text-[14px] text-gray-500 leading-tight">
                      {item.item?.product_group?.name} | {item.item?.color?.name} | {item.item?.size?.name}
                    </div>
                    <div className="text-[14px] font-mono text-gray-400 leading-none">{item.barcode_id}</div>
                  </td>
                  <td className="p-2 text-gray-600 text-[15px]">{item.hsn_code || '-'}</td>
                  <td className="p-2 text-center text-gray-600 text-[15px]">
                    {item.gst_rate ? `${(Number(item.gst_rate) * 100).toFixed(0)}%` : (returnRecord.gst_type === 'IGST' ? (returnRecord.igst_amount > 0 ? 'IGST' : '-') : (returnRecord.cgst_amount > 0 ? 'CGST/SGST' : '-'))}
                  </td>
                  <td className="p-2 text-center font-bold text-blue-600 text-[15px]">{item.quantity || 1}</td>
                  <td className="p-2">
                    <span className="px-1 py-0.5 bg-red-50 text-red-700 rounded text-[14px] font-bold uppercase">
                      {item.condition}
                    </span>
                  </td>
                  <td className="p-2 text-gray-600 italic text-[14px]">{item.reason || '-'}</td>
                  <td className="p-2 text-right text-[15px] text-red-600">
                    {Number(item.discount) > 0 ? `${Number(item.discount)}%` : '-'}
                  </td>
                  <td className="p-2 text-right font-bold text-gray-800 text-[15px] text-nowrap">
                    ₹{((Number(item.cost || 0) * (1 - Number(item.discount || 0) / 100)) * (item.quantity || 1)).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Quantity Analysis Section */}
          <div className="mb-6 p-3 bg-gray-50 rounded-lg border border-gray-200">
            <h4 className="text-[15px] font-bold text-gray-800 uppercase tracking-widest mb-2 border-b pb-1">Quantity Analysis</h4>
            <div className="flex flex-wrap gap-4">
              {Object.entries(qtyAnalysis).map(([group, qty]) => (
                <div key={group} className="flex items-center gap-2 bg-white px-3 py-1.5 rounded border border-gray-100 shadow-sm">
                  <span className="text-[15px] text-gray-500 font-medium uppercase tracking-tight">{group}:</span>
                  <span className="text-[19px] font-black text-gray-900">{qty}</span>
                </div>
              ))}
              <div className="flex items-center gap-2 bg-blue-50 px-3 py-1.5 rounded border border-blue-100 shadow-sm">
                <span className="text-[15px] text-blue-600 font-bold uppercase tracking-tight">Total Pieces:</span>
                <span className="text-[19px] font-black text-blue-700">{totalQty}</span>
              </div>
            </div>
          </div>

          {/* Totals Section */}
          <div className="flex justify-between items-start gap-8">
            <div className="flex-1">
              {returnRecord.notes && (
                <div className="bg-yellow-50 p-3 rounded-lg border border-yellow-100">
                  <h4 className="text-[15px] font-bold text-yellow-700 uppercase mb-0.5">Notes</h4>
                  <p className="text-gray-700 text-[15px] italic">{returnRecord.notes}</p>
                </div>
              )}
            </div>
            <div className="w-80 space-y-1.5">
              <div className="flex justify-between items-center text-gray-600 text-[17px] font-bold border-b border-gray-100 pb-1">
                <span>Total Quantity:</span>
                <span className="text-blue-600">{totalQty} Pcs</span>
              </div>
              <div className="flex justify-between items-center text-gray-600 text-[17px]">
                <span>Subtotal:</span>
                <span className="font-medium">₹{Number(returnRecord.total_amount || 0).toLocaleString()}</span>
              </div>
              
              {Number(returnRecord.ledger_discount) > 0 && (
                <div className="flex justify-between items-center text-red-600 text-[15px]">
                  <span>Ledger Discount:</span>
                  <span>-₹{Number(returnRecord.ledger_discount || 0).toLocaleString()}</span>
                </div>
              )}

              {Number(returnRecord.ledger_freight) > 0 && (
                <div className="flex justify-between items-center text-blue-600 text-[15px]">
                  <span>Freight (+{returnRecord.ledger_freight_gst_rate || 5}% GST):</span>
                  <span>+₹{Number(returnRecord.ledger_freight || 0).toLocaleString()}</span>
                </div>
              )}

              {returnRecord.gst_type === 'CGST_SGST' ? (
                <>
                  <div className="flex justify-between items-center text-gray-500 text-[15px]">
                    <span>CGST:</span>
                    <span>₹{Number(returnRecord.cgst_amount || 0).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between items-center text-gray-500 text-[15px]">
                    <span>SGST:</span>
                    <span>₹{Number(returnRecord.sgst_amount || 0).toLocaleString()}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between items-center text-gray-500 text-[15px]">
                  <span>IGST:</span>
                  <span>₹{Number(returnRecord.igst_amount || 0).toLocaleString()}</span>
                </div>
              )}

              <div className="flex justify-between items-center text-[19px] font-black text-gray-900 pt-1 mt-1 border-t-2 border-gray-800">
                <span className="uppercase tracking-tighter">Total Amount:</span>
                <span className="text-red-700 text-[23px] font-black tracking-tight">₹{Number(returnRecord.total_return_amount || 0).toLocaleString()}</span>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="mt-8 pt-6 border-t border-gray-200">
            <div className="grid grid-cols-2 gap-12">
              <div className="text-center">
                <div className="h-12 border-b border-gray-300 mb-2"></div>
                <p className="text-[15px] font-bold text-gray-500 uppercase tracking-widest">Vendor's Signature</p>
              </div>
              <div className="text-center">
                <div className="h-12 border-b border-gray-300 mb-2"></div>
                <p className="text-[15px] font-bold text-gray-500 uppercase tracking-widest">Authorized Signatory</p>
                {returnRecord.created_by_user && <p className="text-[14px] text-gray-400 mt-1 italic uppercase">Issued by: {returnRecord.created_by_user.name}</p>}
              </div>
            </div>
            <div className="mt-8 text-center text-[14px] text-gray-400 uppercase tracking-tight">
              <p>This is a computer-generated document and does not require a physical signature.</p>
              <p>Printed on: {new Date().toLocaleString()}</p>
            </div>
          </div>

          {/* Bottom Controls */}
          <div className="mt-8 flex justify-center gap-4 print:hidden border-t pt-6">
            <button
              onClick={handlePrint}
              className="px-6 py-2.5 bg-red-600 text-white rounded-lg hover:bg-red-700 flex items-center shadow-md transition-all font-bold text-[19px]"
            >
              <Printer className="w-4 h-4 mr-2" />
              Print Invoice
            </button>
            {returnRecord.status?.toLowerCase() !== 'cancelled' && (
              <button
                onClick={() => onDelete(returnId, items, onClose)}
                disabled={cancelling}
                className="px-6 py-2.5 bg-gray-900 text-white rounded-lg hover:bg-black flex items-center shadow-md transition-all font-bold text-[19px] disabled:bg-gray-400"
              >
                {cancelling ? (
                  <Loader className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4 mr-2" />
                )}
                Delete Return
              </button>
            )}
          </div>
        </div>
      </div>
      <style>{`
        @media print {
          @page {
             size: A4 portrait;
             margin: 15mm !important;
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
            visibility: visible !important;
          }

          #purchase-return-print-area {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            height: auto !important;
            display: block !important;
            margin: 0 !important;
            padding: 0 !important;
            visibility: visible !important;
            z-index: 99999 !important;
            background: white !important;
          }

          /* Target the modal container and force it to be static and take full width */
          .fixed.inset-0 {
            position: static !important;
          }

          /* Remove modal styling that blocks flow */
          .max-w-4xl, .max-h-[95vh], .shadow-2xl, .rounded-xl, .overflow-hidden, .overflow-y-auto {
            max-width: none !important;
            max-height: none !important;
            width: 100% !important;
            height: auto !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            overflow: visible !important;
            border: none !important;
            display: block !important;
          }

          #printable-invoice {
            display: block !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
            height: auto !important;
          }

          /* Explicitly hide controls */
          .print\\:hidden, button, .lucide, .flex-none.bg-gray-900 {
            display: none !important;
          }

          /* Keep colors for print */
          .text-red-600 { color: #dc2626 !important; -webkit-print-color-adjust: exact; }
          .bg-gray-50 { background-color: #f9fafb !important; -webkit-print-color-adjust: exact; }
          .bg-gray-800 { background-color: #1f2937 !important; -webkit-print-color-adjust: exact; }
          .text-white { color: white !important; -webkit-print-color-adjust: exact; }
          .bg-blue-50 { background-color: #eff6ff !important; -webkit-print-color-adjust: exact; }
          .text-blue-700 { color: #1d4ed8 !important; -webkit-print-color-adjust: exact; }
        }
      `}</style>
    </div>,
    document.body
  );
}
