import { generateBarcodeDataURL } from '../utils/barcodeGenerator';
import { formatLoyaltyCardNumber } from '../utils/loyalty';

interface LoyaltyCardProps {
  customer: {
    name: string;
    mobile: string;
    card_no: string | null;
    loyalty_points_balance?: number | string;
  };
  onClose: () => void;
}

export default function LoyaltyCardPrint({ customer, onClose }: LoyaltyCardProps) {
    const formattedCardNo = formatLoyaltyCardNumber(customer.card_no);

    const barcodeDataURL = generateBarcodeDataURL(customer.card_no || '00000000', {
      width: 2,
      height: 40,
      displayValue: false
    });

    const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Loyalty Card - ${customer.name}</title>
  <style>
    @page {
      size: 86mm 54mm;
      margin: 0;
    }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      width: 86mm;
      height: 54mm;
      font-family: 'Arial', sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
      overflow: hidden;
    }
    .card {
      width: 86mm;
      height: 54mm;
      background: linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%);
      color: white;
      padding: 5mm;
      position: relative;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 2mm;
    }
    .store-name {
      font-size: 10pt;
      font-weight: 900;
      letter-spacing: 2px;
      color: #FFD700;
    }
    .customer-name {
      font-size: 14pt;
      font-weight: 700;
      color: #ffffff;
      margin-bottom: 1mm;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .mobile {
      font-size: 8pt;
      color: rgba(255,255,255,0.7);
      margin-bottom: 3mm;
    }
    .barcode-container {
      background: white;
      padding: 1.5mm;
      border-radius: 1mm;
      display: inline-block;
      margin-top: auto;
    }
    .barcode-img {
      height: 10mm;
      width: 100%;
      display: block;
    }
    .card-number {
      font-size: 8pt;
      letter-spacing: 1.5px;
      color: #000;
      font-family: monospace;
      text-align: center;
      margin-top: 0.5mm;
    }
    .points-section {
      position: absolute;
      bottom: 5mm;
      right: 5mm;
      text-align: right;
    }
    .points-label {
      font-size: 6pt;
      color: rgba(255,255,255,0.6);
      text-transform: uppercase;
    }
    .points-value {
      font-size: 12pt;
      font-weight: 700;
      color: #FFD700;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div class="store-name">PRATAP SONS HERITAGE</div>
    </div>
    <div class="customer-name">${customer.name.toUpperCase()}</div>
    <div class="mobile">Mob: ${customer.mobile}</div>
    
    <div class="barcode-container">
      <img src="${barcodeDataURL}" class="barcode-img" alt="Barcode" />
      <div class="card-number">${formattedCardNo}</div>
    </div>
  </div>
  <script>
    window.onload = () => { window.print(); window.close(); };
  </script>
</body>
</html>`;

  const handlePrint = () => {
    const printWindow = window.open('', '_blank', 'width=400,height=300');
    if (!printWindow) return;

    printWindow.document.write(html);
    printWindow.document.close();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-md">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xl font-bold text-gray-800">Customer Loyalty Card</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">✕</button>
        </div>

        {/* Card Preview */}
        <div className="flex justify-center mb-5">
          <div
            className="relative overflow-hidden text-white flex flex-col"
            style={{
              width: '324px', // 86mm * 3.77 px/mm ≈ 324px
              height: '204px', // 54mm * 3.77 px/mm ≈ 204px
              background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)',
              borderRadius: '12px',
              padding: '16px 20px',
              boxShadow: '0 20px 40px rgba(0,0,0,0.4)',
            }}
          >
            {/* Header */}
            <div className="flex items-center justify-between mb-2">
              <span className="font-black text-yellow-400 tracking-widest text-sm">PRATAP SONS HERITAGE</span>
            </div>

            {/* Name */}
            <div className="font-bold text-white truncate" style={{ fontSize: 18, letterSpacing: 0.5 }}>
              {customer.name.toUpperCase()}
            </div>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.7)', marginBottom: 12 }}>
              Mob: {customer.mobile}
            </div>

            {/* Barcode Mockup */}
            <div className="mt-auto bg-white p-1 rounded inline-block self-start">
              <img 
                src={generateBarcodeDataURL(customer.card_no || '00000000', { width: 2, height: 40 })} 
                className="h-8 w-full block" 
                alt="Barcode" 
              />
              <div className="text-[9px] text-black text-center font-mono font-bold">
                {formattedCardNo}
              </div>
            </div>

           
          </div>
        </div>

        <div className="text-center text-sm text-gray-500 mb-4">
          Card size: 86 × 54 mm (Standard credit card size)
        </div>

        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
          >
            Close
          </button>
          <button
            onClick={handlePrint}
            className="flex-1 py-2 bg-gradient-to-r from-yellow-500 to-amber-500 text-white rounded-lg hover:from-yellow-600 hover:to-amber-600 font-semibold"
          >
            🖨️ Print Card
          </button>
        </div>
      </div>
    </div>
  );
}
