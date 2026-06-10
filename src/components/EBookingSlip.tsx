import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { bookingsApi } from '../lib/api';
import { X, Printer } from 'lucide-react';

interface EBookingSlipProps {
  bookingId: string;
  onClose: () => void;
}

export default function EBookingSlip({ bookingId, onClose }: EBookingSlipProps) {
  const [booking, setBooking] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadBookingData();
  }, [bookingId]);

  const loadBookingData = async () => {
    try {
      // Single backend call — returns booking + items + inventory details in one SQL join.
      // No Supabase, no batchScanBarcodes loop.
      const res = await bookingsApi.findById(bookingId);
      if (res.success && res.data) {
        setBooking(res.data);
      }
    } catch (err) {
      console.error('Error loading booking for slip:', err);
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
        <div className="bg-white rounded-lg p-8">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      </div>
    );
  }

  if (!booking) return null;

  const totalMrp = (booking.items || []).reduce(
    (sum: number, item: any) => sum + (Number(item.mrp) || 0),
    0
  );
  const discount = Number(booking.discount_amount) || 0;
  const discountVal =
    booking.discount_type === 'percent' ? (totalMrp * discount) / 100 : discount;
  const netAmount = totalMrp - discountVal;

  return createPortal(
    <div
      className="fixed inset-0 bg-black/70 flex items-start justify-center z-[9999] p-4 pt-12 overflow-auto print:static print:block print:p-0 print:bg-white"
      id="e-booking-slip-area"
    >
      <div className="relative print:static flex flex-col gap-4 items-center">

        {/* Control Header */}
        <div className="bg-blue-600 p-2 flex justify-between items-center print:hidden rounded-t-lg shadow-lg w-full max-w-[3.5in]">
          <span className="text-white font-bold text-xs uppercase tracking-wider">E-Booking Slip (3")</span>
          <div className="flex gap-2">
            <button
              onClick={handlePrint}
              className="p-1.5 bg-white text-blue-600 rounded hover:bg-gray-100 flex items-center text-[10px] font-bold uppercase transition-all"
            >
              <Printer className="w-3 h-3 mr-1" />
              Print
            </button>
            <button onClick={onClose} className="text-white hover:text-red-300 p-1">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* The Slip Content */}
        <div
          className="bg-white p-4 shadow-2xl print:shadow-none print:p-0 slip-container font-black font-mono"
          style={{
            width: '3in',
            fontSize: '20px',
            lineHeight: '1.4',
          }}
        >
          <div className="text-center mb-4">
            <h2 className="text-lg font-extrabold uppercase mb-1">Pratap Sons Heritage</h2>
            <p className="text-[15px]">Showroom: J-54 Krishna Marg, C-Scheme, Jaipur</p>
            <p className="text-[15px]"> Contact: 90018-02294</p>
            <p className="text-[15px]">Email: pratapsonsheritage1954@gmail.com</p>
            <div className="border-b-2 border-black border-dashed my-3"></div>
            <h3 className="text-base font-black">E-BOOKING: <span>{booking.booking_number}</span> </h3>
          </div>

          <div className="space-y-2 text-[18px] mb-4">
            <div className="flex justify-between items-start">
              <span className="shrink-0">Customer:</span>
              <div className="text-right">
                <div className="font-extrabold text-sm">{booking.customer_name}</div>
                <div className="text-[16px]">{booking.customer_identity}</div>
              </div>
            </div>
            <div className="flex justify-between">
              <span>Date/Time:</span>
              <span>
                {new Date(booking.created_at).toLocaleDateString()}{' '}
                {new Date(booking.created_at).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Floor:</span>
              <span>{booking.floor_name || 'N/A'}</span>
            </div>
          </div>
          <div className="border-b-2 border-black border-dashed mb-3"></div>

          {/* Items Header */}
          <div className="flex font-black text-[16px] mb-1">
            <span className="flex-1">Barcode</span>
            <span className="w-8 text-center">Qty</span>
            <span className="w-20 text-right">Rate</span>
            {discountVal > 0 && <span className="w-20 text-right">Disc</span>}
            <span className="w-20 text-right">Amount</span>
          </div>
          <div className="border-b border-black border-dashed mb-3"></div>

          {/* Items List */}
          <div className="space-y-3 mb-4">
            {(booking.items || []).map((item: any, idx: number) => {
              const itemMrp = Number(item.mrp || 0);
              const headerDiscountAmount = Number(booking.discount_amount) || 0;
              const headerDiscountType = booking.discount_type || 'amount';

              let calculatedDiscount = 0;

              // 1. Item-level discount
              if (item.discount_amount !== undefined && item.discount_amount !== null) {
                calculatedDiscount =
                  item.discount_type === 'percent'
                    ? (itemMrp * Number(item.discount_amount)) / 100
                    : Number(item.discount_amount);
              }
              // 2. Header-level discount distributed proportionally
              else if (headerDiscountAmount > 0) {
                if (headerDiscountType === 'percent') {
                  calculatedDiscount = (itemMrp * headerDiscountAmount) / 100;
                } else {
                  calculatedDiscount =
                    totalMrp > 0 ? (itemMrp / totalMrp) * headerDiscountAmount : 0;
                }
              }

              const itemTotal = itemMrp - calculatedDiscount;

              return (
                <div key={idx} className="text-[17px]">
                  <div className="flex items-center">
                    <span className="flex-1 font-extrabold">{item.barcode_8digit}</span>
                    <span className="w-8 text-center">1</span>
                    <span className="w-20 text-right">{itemMrp.toFixed(2)}</span>
                    {discountVal > 0 && (
                      <span className="w-20 text-right">{calculatedDiscount.toFixed(2)}</span>
                    )}
                    <span className="w-20 text-right font-black">{itemTotal.toFixed(2)}</span>
                  </div>
                  {item.design_no && (
                    <div className="text-[17px] text-black pl-2 font-black flex justify-between items-start">
                      <span>
                        {item.design_no} • {item.product_group}
                      </span>
                      {item.salesman_code && (
                        <span className="text-[14px] bg-gray-100 px-1 rounded ml-2 whitespace-nowrap">
                          S/M: {item.salesman_code}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="border-b-2 border-black border-dashed mb-3"></div>

          {/* Totals */}
          <div className="space-y-2 text-[18px]">
            <div className="flex justify-between">
              <span className="font-extrabold">TOTAL MRP:</span>
              <span>₹{totalMrp.toFixed(2)}</span>
            </div>
            {discountVal > 0 && (
              <div className="flex justify-between">
                <span>TOTAL DISCOUNT:</span>
                <span>-₹{discountVal.toFixed(2)}</span>
              </div>
            )}
            <div className="border-b-2 border-black border-dashed my-2"></div>
            <div className="flex justify-between text-lg font-black bg-gray-100 p-1">
              <span>NET PAYABLE:</span>
              <span>₹{netAmount.toFixed(2)}</span>
            </div>
          </div>

          <div className="border-b-2 border-black border-dashed my-6"></div>

          <div className="text-center text-[17px] space-y-2">
            <p className="font-bold">Thank you for choosing</p>
            <p className="font-black text-sm">PRATAP SONS HERITAGE</p>
            <p className="italic font-bold mt-4 uppercase underline">
              *** Please bring this slip to the billing counter ***
            </p>
            <p className="text-[17px] mt-4 font-black">Provide by www.pratapsons.com</p>
          </div>
        </div>
      </div>

      <style>{`
        @media print {
          @page {
            size: 3in auto;
            margin: 0;
          }
          
          /* DEFINITIVE FIX: Hide the entire app from layout during print */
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

          #e-booking-slip-area {
            position: relative !important;
            width: 3in !important;
            height: auto !important;
            display: block !important;
            margin: 0 !important;
            padding: 0 !important;
            visibility: visible !important;
            background: white !important;
          }

          .slip-container {
            width: 3in !important;
            box-shadow: none !important;
            padding: 2mm !important;
            margin: 0 !important;
            display: block !important;
            visibility: visible !important;
          }

          /* Ensure flex items are restored (after previous destructive * selector) */
          .flex {
            display: flex !important;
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
