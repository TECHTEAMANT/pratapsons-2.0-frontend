import fs from 'fs';

function formatDate(dateInput: any): string {
    if (!dateInput) return "";
    const date = new Date(dateInput);
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${year}-${month}-${day}`;
}

function getCleanItemName(item: any): string {
    const pg = item.product_group || item.product_groups;
    if (pg && pg.group_name) {
        return pg.group_name;
    }
    return 'Retail Store';
}

function mapPurchaseToAccountsNTax(purchaseOrderData: any) {
    const isInterState = purchaseOrderData.gst_type === 'IGST';

    let totalItemsRawCost = 0;
    let totalCgstAmount = 0;
    let totalSgstAmount = 0;
    let totalIgstAmount = 0;

    const ledgerDiscount = parseFloat(purchaseOrderData.ledger_discount || 0);
    const totalPOAmount = purchaseOrderData.purchase_items.reduce((sum: number, item: any) => {
        return sum + ((parseFloat(item.cost_per_item) || 0) * (Number(item.quantity) || 1));
    }, 0);

    const discountRatio = totalPOAmount > 0 ? (1 - (ledgerDiscount / totalPOAmount)) : 1;

    const items = purchaseOrderData.purchase_items.map((item: any) => {
        const qty = Number(item.quantity || 1);
        const rate = parseFloat(item.cost_per_item || 0);
        const rawAmount = parseFloat((qty * rate).toFixed(2));

        totalItemsRawCost += rawAmount;

        const itemTaxable = rawAmount * discountRatio;
        
        let tax = 0;
        if (item.gst_logic === 'AUTO_5_18') {
            tax = (parseFloat(item.mrp || 0) < 2500) ? 5 : 18;
        } else if (item.gst_logic?.includes('5')) {
            tax = 5;
        } else if (item.gst_logic?.includes('12')) {
            tax = 12;
        } else if (item.gst_logic?.includes('18')) {
            tax = 18;
        } else if (item.gst_logic?.includes('28')) {
            tax = 28;
        }

        const taxAmount = itemTaxable * (tax / 100);
        
        if (isInterState) {
            totalIgstAmount += taxAmount;
        } else {
            totalCgstAmount += taxAmount / 2;
            totalSgstAmount += taxAmount / 2;
        }

        return {
            name: getCleanItemName(item),
            ledger: "Retail Purchase",
            hsn: item.hsn_code || item.product_group?.hsn_code || item.product_groups?.hsn_code || '',
            quantity: qty,
            rate: rate,
            tax: tax,
            discount: 0,
            godown: "Retail Store",
            amount: rawAmount,
            uqc: "PCS",
            cess: null,
            description: null
        };
    });

    const otherLedger = [];

    const FRIGHTAmount = parseFloat(purchaseOrderData.ledger_freight || 0);
    const FRIGHTGstRate = parseFloat(purchaseOrderData.ledger_freight_gst_rate || 0);
    let freightCgst = 0;
    let freightSgst = 0;
    let freightIgst = 0;

    if (FRIGHTAmount > 0) {
        otherLedger.push({ typeOfLedger: "OTHER", ledger: "FRIGHT", description: "FRIGHT", amount: FRIGHTAmount });
        if (FRIGHTGstRate > 0) {
            const taxAmt = parseFloat((FRIGHTAmount * (FRIGHTGstRate / 100)).toFixed(2));
            if (isInterState) {
                freightIgst = taxAmt;
            } else {
                freightCgst = parseFloat((taxAmt / 2).toFixed(2));
                freightSgst = parseFloat((taxAmt / 2).toFixed(2));
            }
        }
    }
    
    if (ledgerDiscount > 0) {
        otherLedger.push({ typeOfLedger: "OTHER", ledger: "Discount", description: "Ledger Discount", amount: -ledgerDiscount });
    }

    const manualGst = purchaseOrderData.manual_gst_amount !== null && purchaseOrderData.manual_gst_amount !== undefined
        ? parseFloat(purchaseOrderData.manual_gst_amount)
        : null;

    let finalCgst = 0;
    let finalSgst = 0;
    let finalIgst = 0;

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

    if (finalCgst > 0) {
        otherLedger.push({ typeOfLedger: "CGST", ledger: "Cgst", description: "CGST", amount: finalCgst });
    }
    if (finalSgst > 0) {
        otherLedger.push({ typeOfLedger: "SGST", ledger: "Sgst", description: "SGST", amount: finalSgst });
    }
    if (finalIgst > 0) {
        otherLedger.push({ typeOfLedger: "IGST", ledger: "Igst", description: "IGST", amount: finalIgst });
    }

    const itemsRawTotal = totalItemsRawCost;
    const exactTotal = itemsRawTotal + FRIGHTAmount - ledgerDiscount + finalCgst + finalSgst + finalIgst;
    
    const poTotalAmount = parseFloat(purchaseOrderData.total_amount || 0);
    const roundedTotal = poTotalAmount > 0 ? poTotalAmount : Math.round(exactTotal);
    const roundOffAmount = parseFloat((roundedTotal - exactTotal).toFixed(2));

    if (Math.abs(roundOffAmount) >= 0.01) {
        otherLedger.push({ typeOfLedger: "OTHER", ledger: "Round Off", description: "Round Off", amount: roundOffAmount });
    }

    return {
        company: 'TEST',
        amount: roundedTotal,
        invoiceType: "goods",
        voucherType: "Retail Purchase",
        isOptional: false,
        invoiceNumber: purchaseOrderData.po_number || purchaseOrderData.order_number || `PUR-${Date.now()}`,
        invoiceDate: purchaseOrderData.vendor_invoice_date ? formatDate(purchaseOrderData.vendor_invoice_date) : formatDate(purchaseOrderData.order_date),
        supplierInvoiceNo: purchaseOrderData.invoice_number || "",
        supplierInvoiceDate:purchaseOrderData.vendor_invoice_date ? formatDate(purchaseOrderData.vendor_invoice_date) : formatDate(purchaseOrderData.order_date),
        dueDate: formatDate(purchaseOrderData.vendor_invoice_date || purchaseOrderData.order_date ),
        conversionRate: { rate: "" },
        placeOfSupply: purchaseOrderData.place_of_supply || "Rajasthan",
        supplier: (() => {
            const vendor = purchaseOrderData.vendor || purchaseOrderData.vendors;
            if (vendor) {
                return vendor.vendor_code ? `${vendor.vendor_code} ${vendor.name}` : vendor.name;
            }
            return `${purchaseOrderData.vendor_name || "unknown vendor"}`;
        })(),
        supplierGst: purchaseOrderData.vendor?.gstin || purchaseOrderData.vendors?.gstin || "",
        items: items,
        additionalItems: [],
        otherLedger: otherLedger,
        referenceNumber: "",
        referenceDate: "",
        otherReference: "",
        purchaseOrderNumber: "",
        termsOfPayment: "",
        natureOfProcessing: "",
        ewayBillDetails: null,
        consignee: null,
        dispatch: null
    };
}

const data = JSON.parse(fs.readFileSync('../backend/Pratap-sons-retail-backend/po_data.json', 'utf8'));

for (const po of data) {
    const payload = mapPurchaseToAccountsNTax(po);
    console.log(`\n============== PO: ${po.invoice_number} ==================`);
    console.log(JSON.stringify(payload, null, 2));
}
