import { useEffect, useState } from 'react';
import { creditCouponsApi } from '../lib/api';
import { X, Printer, Scissors } from 'lucide-react';
import { Button } from './ui/button';

interface CreditCouponPDFProps {
  couponNo: string;
  onClose: () => void;
}

export default function CreditCouponPDF({ couponNo, onClose }: CreditCouponPDFProps) {
  const [coupon, setCoupon] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadCoupon();
  }, [couponNo]);

  const loadCoupon = async () => {
    try {
      const res = await creditCouponsApi.getDetails(couponNo);
      if (res.success) {
        setCoupon(res.data);
      }
    } catch (err) {
      console.error('Error loading coupon for print:', err);
    } finally {
      setLoading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading) return null;
  if (!coupon) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4 print:p-0 print:bg-white">
      <div className="bg-white rounded-xl shadow-2xl max-w-md w-full overflow-hidden print:shadow-none print:max-w-none print:w-[80mm]">
        {/* Header - Hidden in Print */}
        <div className="p-4 bg-gray-100 border-b flex justify-between items-center print:hidden">
          <h3 className="font-bold flex items-center gap-2">
            <Printer className="w-4 h-4" /> Print Credit Coupon
          </h3>
          <button onClick={onClose} className="p-1 hover:bg-gray-200 rounded">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Coupon Content */}
        <div className="p-8 print:p-4 text-center">
          <div className="border-4 border-dashed border-gray-300 p-6 rounded-2xl relative">
            <Scissors className="absolute -top-3 left-1/2 -translate-x-1/2 text-gray-400 bg-white px-2 w-10 h-6 print:hidden" />
            
            <h1 className="text-2xl font-black text-gray-900 mb-1">PRATAP SONS</h1>
            <p className="text-[10px] text-gray-500 mb-4 uppercase tracking-widest">Credit Coupon</p>

            <div className="bg-gray-900 text-white py-3 px-4 rounded-lg mb-6">
              <p className="text-xs uppercase tracking-tighter opacity-70">Coupon Value</p>
              <p className="text-3xl font-black">₹{Number(coupon.amount).toFixed(2)}</p>
            </div>

            <div className="space-y-4">
              <div>
                <p className="text-[10px] text-gray-400 uppercase">Coupon Number</p>
                <p className="text-xl font-mono font-bold tracking-wider">{coupon.coupon_no}</p>
              </div>

              <div>
                <p className="text-[10px] text-gray-400 uppercase">Customer Information</p>
                <p className="text-sm font-black text-gray-900">{coupon.customer?.name || 'Unknown Customer'}</p>
                <p className="text-xs font-mono font-bold text-gray-500">{coupon.customer_mobile}</p>
              </div>

              <div className="pt-4 border-t border-gray-100">
                <p className="text-[9px] text-gray-400 leading-tight">
                  This coupon is valid for a single transaction only.<br/>
                  Please present this coupon at the time of billing.
                </p>
              </div>
            </div>
          </div>
          
          <div className="mt-8 flex gap-3 print:hidden">
            <Button onClick={onClose} variant="outline" className="flex-1">Close</Button>
            <Button onClick={handlePrint} className="flex-1 bg-gray-900 hover:bg-black">
              <Printer className="w-4 h-4 mr-2" /> Print Now
            </Button>
          </div>
        </div>
      </div>

      <style>{`
        @media print {
          @page {
            size: 80mm auto;
            margin: 0;
          }
          body * {
            visibility: hidden;
          }
          .print\\:block, .print\\:block * {
            visibility: visible;
          }
          /* This ensures only our modal content prints */
          div.fixed {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            background: white !important;
            width: 100% !important;
            height: auto !important;
          }
          div.fixed > div {
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
            visibility: visible !important;
          }
          div.fixed > div * {
            visibility: visible !important;
          }
        }
      `}</style>
    </div>
  );
}
