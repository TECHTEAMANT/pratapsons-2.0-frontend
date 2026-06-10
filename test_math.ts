import * as fs from 'fs';

function testMath() {
  const data = JSON.parse(fs.readFileSync('../backend/Pratap-sons-retail-backend/po_data.json', 'utf8'));

  for (const po of data) {
    const isInterState = po.gst_type === 'IGST';
    
    // We will do exact math as mapPurchaseToAccountsNTax does
    let totalItemsRawCost = 0;
    let totalCgstAmount = 0;
    let totalSgstAmount = 0;
    let totalIgstAmount = 0;

    // Calculate sum of quantities to smear discount
    const totalQty = po.purchase_items.reduce((sum: number, item: any) => sum + (Number(item.quantity) || 1), 0);
    const ledgerDiscount = parseFloat(po.ledger_discount || 0);

    const items = po.purchase_items.map((item: any) => {
      const qty = Number(item.quantity || 1);
      const rate = parseFloat(item.cost_per_item || 0);
      const rawAmount = qty * rate;

      totalItemsRawCost += rawAmount;

      const discountRatio = totalItemsRawCost > 0 ? (1 - (ledgerDiscount / totalItemsRawCost)) : 1; // Wait, this is WRONG! The frontend does: totalItemsRawCost is accumulated, so discountRatio uses the running sum? 
      // Let's check frontend logic for discountRatio. It was:
      // const totalQty = purchaseOrderData.purchase_items.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0);
      // const discountRatio = totalItemsRawCost > 0 ? (1 - (ledgerDiscount / totalItemsRawCost)) : 1; 
      // NO, the frontend says:
      // const totalPOAmount = purchaseOrderData.purchase_items.reduce((sum, item) => sum + ((parseFloat(item.cost_per_item) || 0) * (Number(item.quantity) || 1)), 0);
      // const discountRatio = totalPOAmount > 0 ? (1 - (ledgerDiscount / totalPOAmount)) : 1;

      return { qty, rate, rawAmount, item };
    });

    const totalPOAmount = po.purchase_items.reduce((sum: number, item: any) => sum + ((parseFloat(item.cost_per_item) || 0) * (Number(item.quantity) || 1)), 0);
    const discountRatio = totalPOAmount > 0 ? (1 - (ledgerDiscount / totalPOAmount)) : 1;

    items.forEach((obj: any) => {
        const { rawAmount, item } = obj;
        const itemTaxable = rawAmount * discountRatio;
        
        let tax = 0;
        if (item.gst_logic === 'AUTO_5_18') {
            tax = (parseFloat(item.mrp || 0) < 2500) ? 5 : 18;
        } else if (item.gst_logic?.includes('5')) { tax = 5; }
        else if (item.gst_logic?.includes('12')) { tax = 12; }
        else if (item.gst_logic?.includes('18')) { tax = 18; }
        else if (item.gst_logic?.includes('28')) { tax = 28; }

        const taxAmount = itemTaxable * (tax / 100);
        
        if (isInterState) {
            totalIgstAmount += taxAmount;
        } else {
            totalCgstAmount += taxAmount / 2;
            totalSgstAmount += taxAmount / 2;
        }
    });

    const otherLedger = [];
    const FRIGHTAmount = parseFloat(po.ledger_freight || 0);
    const FRIGHTGstRate = parseFloat(po.ledger_freight_gst_rate || 0);
    let freightCgst = 0;
    let freightSgst = 0;
    let freightIgst = 0;

    if (FRIGHTAmount > 0) {
        otherLedger.push({ ledger: "FRIGHT", amount: FRIGHTAmount });
        if (FRIGHTGstRate > 0) {
            const taxAmt = parseFloat((FRIGHTAmount * (FRIGHTGstRate / 100)).toFixed(2));
            if (isInterState) freightIgst = taxAmt;
            else {
                freightCgst = parseFloat((taxAmt / 2).toFixed(2));
                freightSgst = parseFloat((taxAmt / 2).toFixed(2));
            }
        }
    }
    
    if (ledgerDiscount > 0) {
        otherLedger.push({ ledger: "Discount", amount: -ledgerDiscount });
    }

    const manualGst = po.manual_gst_amount !== null && po.manual_gst_amount !== undefined ? parseFloat(po.manual_gst_amount) : null;
    let finalCgst = 0; let finalSgst = 0; let finalIgst = 0;

    if (manualGst !== null) {
        if (isInterState) {
            finalIgst = manualGst;
        } else {
            finalCgst = parseFloat((manualGst / 2).toFixed(2));
            finalSgst = manualGst - finalCgst;
        }
    } else {
        finalCgst = parseFloat((totalCgstAmount + freightCgst).toFixed(2));
        finalSgst = parseFloat((totalSgstAmount + freightSgst).toFixed(2));
        finalIgst = parseFloat((totalIgstAmount + freightIgst).toFixed(2));
    }

    if (finalCgst > 0) otherLedger.push({ ledger: "Cgst", amount: finalCgst });
    if (finalSgst > 0) otherLedger.push({ ledger: "Sgst", amount: finalSgst });
    if (finalIgst > 0) otherLedger.push({ ledger: "Igst", amount: finalIgst });

    const exactTotal = totalPOAmount + FRIGHTAmount - ledgerDiscount + finalCgst + finalSgst + finalIgst;
    const poTotalAmount = parseFloat(po.total_amount || 0);
    const roundedTotal = poTotalAmount > 0 ? poTotalAmount : Math.round(exactTotal);
    const roundOffAmount = parseFloat((roundedTotal - exactTotal).toFixed(2));

    if (Math.abs(roundOffAmount) >= 0.01) {
        otherLedger.push({ ledger: "Round Off", amount: roundOffAmount });
    }

    console.log(`\nPO: ${po.invoice_number}`);
    console.log(`totalPOAmount (items sum):`, totalPOAmount);
    console.log(`ledgerDiscount:`, ledgerDiscount);
    console.log(`exactTotal before roundoff:`, exactTotal);
    console.log(`PO Total Amount (from DB):`, poTotalAmount);
    console.log(`calculated roundOffAmount:`, roundOffAmount);
    console.log(`Other ledgers:`, otherLedger);
  }
}

testMath();
