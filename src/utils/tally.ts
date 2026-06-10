const formatDate = (date: any) => {
    if (!date) return new Date().toISOString().split('T')[0] + 'T00:00:00.000Z';
    const d = new Date(date);
    if (isNaN(d.getTime())) return new Date().toISOString().split('T')[0] + 'T00:00:00.000Z';
    return d.toISOString().split('T')[0] + 'T00:00:00.000Z';
};

const TALLY_WHITELIST = [
    "Dupatta",
    "Gown",
    "Indo western",
    "Lehenga set",
    "Pant",
    "Readymade",
    "Saree",
    "Stitched saree",
    "Suit pcs",
    "Tunic",
    "Tunic set"
];

const getCleanItemName = (item: any): string => {
    // Helper to safely extract name from potential array or nested object
    const extractName = (target: any) => {
        if (!target) return null;
        const obj = Array.isArray(target) ? target[0] : target;
        if (!obj) return null;
        
        const potentialName = obj.name || obj.group_name || obj.product_group_name || obj.group?.name;
        // Basic check: if it's just a number or code, it might not be the friendly name (like 'Saree')
        if (potentialName && !/^\d+$/.test(String(potentialName))) {
            return String(potentialName);
        }
        return null;
    };

    // Helper: Match against whitelist
    const findWhitelistedName = (name: string | null) => {
        if (!name) return null;
        const lowerName = String(name).toLowerCase();
        // Check exact match first
        const exactMatch = TALLY_WHITELIST.find(w => w.toLowerCase() === lowerName);
        if (exactMatch) return exactMatch;
        // Check keyword match (e.g. "Cotton Saree" -> "Saree")
        const partialMatch = TALLY_WHITELIST.find(w => lowerName.includes(w.toLowerCase()));
        if (partialMatch) return partialMatch;
        return null;
    };

    // 1. Prefer formal product group name
    const rawGroupName = 
        extractName(item.product_group) || 
        extractName(item.product_groups) || 
        extractName(item.product_item?.product_group) || 
        extractName(item.product_item?.product_groups) || 
        extractName(item.product_items?.product_group) || 
        extractName(item.product_items?.product_groups);

    const matchedGroupName = findWhitelistedName(rawGroupName);
    if (matchedGroupName) return matchedGroupName;

    // 2. Fallback to product_description (smart parsing)
    const desc = item.product_description || item.description || '';
    if (desc) {
        // Try to find a whitelisted name inside the description first
        const matchedDescName = findWhitelistedName(desc);
        if (matchedDescName) return matchedDescName;

        // Otherwise use smart parsing to find a category-like part
        const parts = desc.split(/[|]| - /).map((p: any) => p.trim()).filter(Boolean);
        if (parts.length > 0) {
            // Check if second part (after code) is in whitelist
            if (parts.length > 1) {
                const p1Match = findWhitelistedName(parts[1]);
                if (p1Match) return p1Match;
            }
            // Check if first part is in whitelist
            const p0Match = findWhitelistedName(parts[0]);
            if (p0Match) return p0Match;
        }
    }

    // 3. Last resort fallback (must be a whitelisted name)
    return findWhitelistedName(item.product_group_name) || 'Readymade';
};

const resolveItemMrp = (item: any): number => {
    // 1. Highest priority: Explicit MRP (Inclusive)
    if (item.mrp) return parseFloat(item.mrp);

    // 2. Identify base price and tax percentage
    const amount = parseFloat(item.amount || item.rate || item.selling_price || 0);
    const taxPerc = parseFloat(item.gst_percentage || item.tax || item.gst_rate || item.tax_rate || 0);

    // 3. Heuristic: If we have a base amount and tax percentage, but no MRP, 
    // check if reconstructing MRP (amount * (1 + tax%)) might be necessary.
    // In some records, 'rate' is exclusive. In others, it's inclusive.
    if (taxPerc > 0 && amount > 0) {
        // If the amount is exactly what we'd expect for an exclusive base of common garments,
        // or if it's significantly lower than expected MRP, we reconstruct.
        // For INV2627000007, 9318 * 1.05 = 9783.9.
        const reconstructed = amount * (1 + (taxPerc / 100));
        
        // If we have any hint that the input was exclusive (e.g. from TallySync state), we use reconstruction.
        // Otherwise, we default to treating it as inclusive unless it's obviously a base price.
        if (item.is_base_price || (item.selling_price && item.rate && item.selling_price !== item.rate)) {
             return reconstructed;
        }
        
        // Default safety: In Tally exports, 'amount' is often the Exclusive base.
        // We favor reconstruction to avoid the "9739 instead of 11500" error.
        return reconstructed;
    }

    return amount;
};

const resolveItemGstPercentage = (item: any): number => {
    // 1. Direct field checks
    const tax = parseFloat(item.gst_percentage || item.tax || item.gst_rate || item.tax_rate || 0);
    if (tax > 0) return tax;

    // 2. Auto-Tax Fallback based on HSN Code chapter
    const mrp = resolveItemMrp(item);
    const hsn = String(item.hsn_code || item.hsn || '');
    
    // Garment/Apparel HSNs: Chapter 61 (knitted), 62 (woven), 63 (made-up textile)
    if (hsn.startsWith('61') || hsn.startsWith('62') || hsn.startsWith('63')) {
        return mrp < 2500 ? 5 : 18;
    }

    // Textile Fabrics HSNs: Chapter 50-59 (sarees, fabric, silk, cotton, synthetic etc)
    // HSN 540822 = woven saree, 5208 = cotton fabric, 5402 = synthetic filament etc.
    // if (hsn.startsWith('50') || hsn.startsWith('51') || hsn.startsWith('52') ||
    //     hsn.startsWith('53') || hsn.startsWith('54') || hsn.startsWith('55') ||
    //     hsn.startsWith('56') || hsn.startsWith('57') || hsn.startsWith('58') ||
    //     hsn.startsWith('59')) {
    //     return 5;
    // }

    // 3. Name-based fallback for items with non-standard/internal HSN codes
    const cleanName = getCleanItemName(item).toLowerCase();
    
    // Textile/Fabric items that should always be 5% (regardless of MRP)
    const textileNames = ['saree', 'suit pc', 'suit piece', 'unstitched', 'fabric'];
    if (textileNames.some(kw => cleanName.includes(kw))) {
        return 5;
    }

    const garmentNames = [
        'stitched saree', 'lehenga', 'gown', 'suit', 'dupatta',
        'tunic', 'pant', 'readymade', 'indo western', 'lehenga set', 'tunic set'
    ];
    const isGarment = garmentNames.some(keyword => cleanName.includes(keyword));
    if (isGarment) {
        // Apply same GST logic as readymade garments: 5% below ₹2500, 18% above
        return mrp < 2500 ? 5 : 18;
    }

    return 0;
};

const resolveAdditionalCharges = (data: any): { total: number, base: number, gst: number } => {
    // Aggregate Total Aliases
    const total = Math.max(
        Math.abs(parseFloat(data.additional_charges_total_returned || 0)),
        Math.abs(parseFloat(data.additional_charges_total || 0)),
        Math.abs(parseFloat(data.additional_charges || 0)),
        Math.abs(parseFloat(data.total_charges || 0)),
        Math.abs(parseFloat(data.adjustment || 0)),
        Math.abs(parseFloat(data.adj_amount || 0)),
        Math.abs(parseFloat(data.return_charges || 0)),
        Math.abs(parseFloat(data.charges || 0)),
        Math.abs(parseFloat(data.ledger_freight || 0)),
        Math.abs(parseFloat(data.freight_amount || 0))
    );
    
    // Base Amount Aliases
    const base = Math.max(
        Math.abs(parseFloat(data.additional_charges_returned || 0)),
        Math.abs(parseFloat(data.additional_charges_base || 0)),
        Math.abs(parseFloat(data.charges_base || 0)),
        Math.abs(parseFloat(data.adjustment_base || 0)),
        Math.abs(parseFloat(data.adj_base || 0))
    );
    
    // GST Amount Aliases
    const gst = Math.max(
        Math.abs(parseFloat(data.additional_charges_gst_returned || 0)),
        Math.abs(parseFloat(data.additional_charges_gst || 0)),
        Math.abs(parseFloat(data.charges_gst || 0)),
        Math.abs(parseFloat(data.adjustment_gst || 0)),
        Math.abs(parseFloat(data.adj_gst || 0))
    );
    
    // If base is missing but total exists, estimate base (Gross Down by 18% or assume 0 tax if not provided)
    if (total > 0 && base === 0) {
        if (gst > 0) return { total, base: total - gst, gst };
        return { total, base: total, gst: 0 };
    }

    return { total, base, gst };
};

/**
 * Reconstruction Helper (v2.0): Calculates the original net payable of an invoice 
 * from its component items, discounts, and charges. 
 * This is CRITICAL for Tally Sync to ensure 'Sales Receipt' vouchers match 
 * the 'Sales' vouchers even after a partial return has reduced the database 'net_payable'.
 */
export function getInvoiceOriginalNetPayable(invoice: any): number {
    // 1. Get items robustly
    const rawItems = invoice.items || invoice.invoice_items || invoice.sales_invoice_items || [];
    
    // 2. Resolve MRP Total (Gross Incl. GST)
    const totalLinesMrpIncl = rawItems.reduce((acc: number, it: any) => acc + (resolveItemMrp(it) * (it.quantity || 1)), 0);
    
    // 3. Resolve Additional Charges
    const charges = resolveAdditionalCharges(invoice);
    const totalChargesIncl = charges.total;
    
    // 4. Resolve Discounts (Consistent with mapSalesToAccountsNTax logic)
    const itemDisc = rawItems.reduce((acc: number, it: any) => acc + (parseFloat(it.discount || 0) * (it.quantity || 1)), 0);
    const explicitHeaderDiscounts = 
        Number(invoice.voucher_discount || 0) + 
        Number(invoice.special_discount || 0) + 
        Number(invoice.loyalty_redemption_amount || 0);
    
    // Determine if header discounts were already distributed into line items
    const headerAlreadyDistributed = explicitHeaderDiscounts > 0 && itemDisc >= (explicitHeaderDiscounts * 0.99);
    
    let totalEffectiveDiscountIncl = headerAlreadyDistributed ? itemDisc : (itemDisc + explicitHeaderDiscounts);
    
    // Safety check for empty/zero discounts
    if (itemDisc < 0.01 && explicitHeaderDiscounts < 0.01) {
        totalEffectiveDiscountIncl = 0;
    }
    
    // 5. Reconstruct Final Gross Total
    return Math.round(totalLinesMrpIncl + totalChargesIncl - totalEffectiveDiscountIncl);
}

export interface TallyInvoiceItem {
  item_id: string;
  barcode_id: string;
  description: string;
  hsn_code: string;
  quantity: number;
  mrp: number;
  discount: number;
  taxable_value: number;
  gst_percentage: number;
  cgst_amount: number;
  sgst_amount: number;
  total_value: number;
}

export interface TallyProductGroup {
  product_group_id: string;
  product_group_code: string;
  product_group_name: string;
  hsn_code: string;
  items: TallyInvoiceItem[];
  total_quantity: number;
  total_taxable_value: number;
  total_cgst: number;
  total_sgst: number;
  total_value: number;
}

export interface TallyInvoiceExport {
  invoice_id: string;
  invoice_number: string;
  invoice_date: string;
  customer: {
    name: string;
    mobile: string;
    gstin?: string;
    place_of_supply?: string;
  };
  product_groups: TallyProductGroup[];
  totals: {
    total_mrp: number;
    total_discount: number;
    total_taxable_value: number;
    total_cgst_5: number;
    total_sgst_5: number;
    total_cgst_18: number;
    total_sgst_18: number;
    total_gst: number;
    round_off: number;
    net_payable: number;
  };
  payment: {
    mode: string;
    loyalty_points_redeemed: number;
    loyalty_amount_redeemed: number;
  };
}

export async function generateTallyExportData(invoiceData: any): Promise<TallyInvoiceExport> {
  const productGroupsMap: { [key: string]: TallyProductGroup } = {};

  invoiceData.sales_invoice_items.forEach((item: any) => {
    const productGroupId = item.product_items?.product_group || '';
    const productGroupCode = item.product_items?.product_groups?.group_code || '';
    const productGroupName = item.product_items?.product_groups?.name || '';
    const hsnCode = item.hsn_code || item.product_items?.product_groups?.hsn_code || '';

    if (!productGroupsMap[productGroupId]) {
      productGroupsMap[productGroupId] = {
        product_group_id: productGroupId,
        product_group_code: productGroupCode,
        product_group_name: productGroupName,
        hsn_code: hsnCode,
        items: [],
        total_quantity: 0,
        total_taxable_value: 0,
        total_cgst: 0,
        total_sgst: 0,
        total_value: 0,
      };
    }

    const tallyItem: TallyInvoiceItem = {
      item_id: item.item_id,
      barcode_id: item.product_items?.barcode_id || '',
      description: item.product_description || '',
      hsn_code: hsnCode,
      quantity: item.quantity || 1,
      mrp: parseFloat(item.mrp || 0),
      discount: parseFloat(item.discount || 0),
      taxable_value: parseFloat(item.taxable_value || 0),
      gst_percentage: parseFloat(item.gst_percentage || 0),
      cgst_amount: parseFloat(item.cgst_amount || 0),
      sgst_amount: parseFloat(item.sgst_amount || 0),
      total_value: parseFloat(item.total_value || 0),
    };

    productGroupsMap[productGroupId].items.push(tallyItem);
    productGroupsMap[productGroupId].total_quantity += tallyItem.quantity;
    productGroupsMap[productGroupId].total_taxable_value += tallyItem.taxable_value;
    productGroupsMap[productGroupId].total_cgst += tallyItem.cgst_amount;
    productGroupsMap[productGroupId].total_sgst += tallyItem.sgst_amount;
    productGroupsMap[productGroupId].total_value += tallyItem.total_value;
  });

  const productGroups = Object.values(productGroupsMap);

  const tallyExport: TallyInvoiceExport = {
    invoice_id: invoiceData.id,
    invoice_number: invoiceData.invoice_number,
    invoice_date: invoiceData.invoice_date,
    customer: {
      name: invoiceData.customer_name || '',
      mobile: invoiceData.customer_mobile || '',
      gstin: invoiceData.customer_gstin || undefined,
      place_of_supply: invoiceData.place_of_supply || undefined,
    },
    product_groups: productGroups,
    totals: {
      total_mrp: parseFloat(invoiceData.total_mrp || 0),
      total_discount: parseFloat(invoiceData.total_discount || 0),
      total_taxable_value: parseFloat(invoiceData.taxable_value || 0),
      total_cgst_5: parseFloat(invoiceData.cgst_5 || 0),
      total_sgst_5: parseFloat(invoiceData.sgst_5 || 0),
      total_cgst_18: parseFloat(invoiceData.cgst_18 || 0),
      total_sgst_18: parseFloat(invoiceData.sgst_18 || 0),
      total_gst: parseFloat(invoiceData.total_gst || 0),
      round_off: parseFloat(invoiceData.round_off || 0),
      net_payable: Math.round(invoiceData.net_payable || 0),
    },
    payment: {
      mode: invoiceData.payment_mode || '',
      loyalty_points_redeemed: parseFloat(invoiceData.loyalty_points_redeemed || 0),
      loyalty_amount_redeemed: parseFloat(invoiceData.loyalty_amount_redeemed || 0),
    },
  };

  return tallyExport;
}

export interface TallyPurchaseItem {
  _id: string;
  name: string;
  ledger: string;
  hsn: string;
  quantity: number;
  rate: number;
  tax: number;
  discount: number;
  godown: string;
  amount: number;
  uqc: string;
  cess: number | null;
  description: string | null;
}

export interface TallyPurchaseExport {
  data: {
    conversionRate: {
      conversionType: string;
      rate: number | null;
    };
    createdBy: {
      role: string;
      _id: string;
    };
    isOptional: boolean;
    currency: string;
    currencySymbol: string;
    tallySync: boolean;
    isTdsSynced: null;
    syncSource: null;
    status: string;
    isDeleted: boolean;
    uploadUrl: string;
    originSource: string;
    _id: string;
    company: string;
    amount: number;
    invoiceType: string;
    voucherType: string;
    invoiceNumber: string;
    invoiceDate: string;
    dueDate: string;
    placeOfSupply: string;
    supplier: string;
    supplierGst: string;
    items: TallyPurchaseItem[];
    additionalItems: any[];
    otherLedger: any[];
    referenceNumber: string;
    referenceDate: string | null;
    otherReference: string;
    purchaseOrderNumber: string;
    purchaseOrderDate: string | null;
    termsOfPayment: string;
    deliveryDocNo: string;
    deliveryDocDate: string | null;
    dispatchDocDate: string | null;
    dispatchedDocNumber: string;
    dispatchedThrough: string;
    destination: string;
    termsOfDelivery: string;
    vesselFlightNo: string;
    billEntryNo: string;
    billEntryDate: string | null;
    portCode: string;
    portLoading: string;
    portDischarge: string;
    countryTo: string;
    placeOfReceiptByShipper: string;
    pincodeConsignor: number | null;
    pincodeConsignee: number | null;
    eWayBillNo: string;
    distance: number;
    dispatchFrom: string;
    shipTo: string;
    mode: string;
    transporterName: string;
    transporterId: string;
    vehicleNo: string;
    narration: string;
    termsAndCondition: string;
    BillAllocation: any[];
    createdAt: string;
    updatedAt: string;
    __v: number;
  };
  success: boolean;
  msg: string;
}

export async function generatePurchaseTallyExportData(purchaseOrderData: any): Promise<TallyPurchaseExport> {
  const itemsGroupedByProductGroup: { [key: string]: any } = {};

  if (purchaseOrderData.purchase_items) {
    purchaseOrderData.purchase_items.forEach((item: any) => {
      const productGroupId = item.product_group || item.product_groups?.name || 'unknown';
      const productGroupName = item.product_groups?.name || item.product_description || 'Unknown';
      const hsnCode = item.product_groups?.hsn_code || '';

      if (!itemsGroupedByProductGroup[productGroupId]) {
        itemsGroupedByProductGroup[productGroupId] = {
          name: productGroupName,
          hsn: hsnCode,
          quantity: 0,
          totalCost: 0,
          items: [],
        };
      }

      itemsGroupedByProductGroup[productGroupId].quantity += item.quantity || 0;
      itemsGroupedByProductGroup[productGroupId].totalCost += parseFloat(item.total_cost || 0);
      itemsGroupedByProductGroup[productGroupId].items.push(item);
    });
  }

  const tallyItems: TallyPurchaseItem[] = Object.values(itemsGroupedByProductGroup).map((group: any) => {
    const avgRate = group.quantity > 0 ? group.totalCost / group.quantity : 0;

    return {
      _id: '', // Placeholder to satisfy interface
      name: getCleanItemName(group),
      ledger: purchaseOrderData.vendors?.name || '',
      hsn: group.hsn || '',
      quantity: group.quantity,
      rate: parseFloat(avgRate.toFixed(2)),
      tax: 0,
      discount: 0,
      godown: 'Retail Store',
      amount: parseFloat(group.totalCost.toFixed(2)),
      uqc: 'PCS',
      cess: null,
      description: null,
    };
  });

  const totalAmount = Math.round(purchaseOrderData.total_amount || 0);

  const tallyExport: TallyPurchaseExport = {
    data: {
      conversionRate: { conversionType: '$', rate: null },
      createdBy: { role: 'client', _id: '' },
      isOptional: false,
      currency: '$',
      currencySymbol: 'INR',
      tallySync: false,
      isTdsSynced: null,
      syncSource: null,
      status: 'pending',
      isDeleted: false,
      uploadUrl: '',
      originSource: 'Manual',
      _id: '',
      company: '',
      amount: totalAmount,
      invoiceType: 'goods',
      voucherType: 'Retail Purchase',
      invoiceNumber: purchaseOrderData.invoice_number || purchaseOrderData.po_number,
      invoiceDate: purchaseOrderData.order_date,
      dueDate: purchaseOrderData.order_date,
      placeOfSupply: '',
      supplier: purchaseOrderData.vendors?.name || '',
      supplierGst: '',
      items: tallyItems,
      additionalItems: [],
      otherLedger: [],
      referenceNumber: purchaseOrderData.po_number || '',
      referenceDate: null,
      otherReference: '',
      purchaseOrderNumber: purchaseOrderData.po_number || '',
      purchaseOrderDate: purchaseOrderData.order_date,
      termsOfPayment: '',
      deliveryDocNo: '',
      deliveryDocDate: null,
      dispatchDocDate: null,
      dispatchedDocNumber: '',
      dispatchedThrough: '',
      destination: '',
      termsOfDelivery: '',
      vesselFlightNo: '',
      billEntryNo: '',
      billEntryDate: null,
      portCode: '',
      portLoading: '',
      portDischarge: '',
      countryTo: '',
      placeOfReceiptByShipper: '',
      pincodeConsignor: null,
      pincodeConsignee: null,
      eWayBillNo: '',
      distance: 0,
      dispatchFrom: '',
      shipTo: '',
      mode: '',
      transporterName: '',
      transporterId: '',
      vehicleNo: '',
      narration: '',
      termsAndCondition: '',
      BillAllocation: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      __v: 0,
    },
    success: true,
    msg: 'Invoice created succesfully',
  };

  return tallyExport;
}

export function downloadTallyJSON(data: any, filename?: string) {
  const jsonString = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || `tally-export.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function generatePurchaseReturnTallyExportData(returnData: any): Promise<any> {
  const tallyItems: any[] = [];
  let totalItemDiscount = 0;
  let totalRawAmount = 0;

  if (returnData.items) {
    returnData.items.forEach((item: any) => {
      const productGroupName = getCleanItemName(item);
      const itemGroup = item.item?.product_group;
      const hsnCode = item.hsn_code || itemGroup?.hsn_code || '';

      const qty = Number(item.quantity || 1);
      const unitCost = parseFloat(item.cost || 0);
      const lineRawCost = unitCost * qty;
      const discPercent = parseFloat(item.discount || 0);
      const lineTaxable = (unitCost * (1 - discPercent / 100)) * qty;
      const lineDiscountAmt = lineRawCost - lineTaxable;

      // Determine per-item GST rate from item data or derive from batch logic
      let itemTaxRate = 0;
      if (item.gst_rate) {
        // Preference 1: Use explicitly provided gst_rate (as percentage)
        itemTaxRate = parseFloat((Number(item.gst_rate) * 100).toFixed(2));
      } else {
        // Preference 2: Use batch-level gst_logic and mrp
        const batch = item.item || item.product_item;
        const logic = batch?.gst_logic || 'AUTO_5_18';
        const itemMrp = Number(batch?.mrp || 0);

        if (logic === 'FLAT_5') {
          itemTaxRate = 5;
        } else if (logic === 'FLAT_18') {
          itemTaxRate = 18;
        } else {
          // Default to AUTO_5_18: 5% if MRP < 2500, else 18%
          itemTaxRate = itemMrp < 2500 ? 5 : 18;
        }
      }

      totalRawAmount += lineRawCost;
      totalItemDiscount += lineDiscountAmt;
      const finalRate = parseFloat(unitCost.toFixed(2));
      const finalAmount = parseFloat((finalRate * qty).toFixed(2));

      tallyItems.push({
        item_id: item.id || '',
        name: productGroupName,
        ledger: "Retail Purchase",
        hsn: hsnCode,
        quantity: qty,
        rate: finalRate,
        tax: itemTaxRate,
        discount: 0,
        godown: 'Retail Store',
        amount: finalAmount,
        uqc: 'PCS',
        cess: null,
        description: null,
      });
    });
  }

  const otherLedger: any[] = [];
  
  // 1. Add Freight if present
  const FRIGHTAmount = parseFloat(returnData.ledger_freight || 0);
  if (FRIGHTAmount > 0) {
    otherLedger.push({
      typeOfLedger: "OTHER",
      ledger: "FRIGHT",
      description: "FRIGHT",
      amount: FRIGHTAmount
    });
  }

  // 2. Add Ledger Discount + Item Discount if present
  const ledgerDiscount = parseFloat(returnData.ledger_discount || 0);
  const totalCombinedDiscount = parseFloat((ledgerDiscount + totalItemDiscount).toFixed(2));
  
  if (totalCombinedDiscount > 0) {
    otherLedger.push({
      typeOfLedger: "OTHER",
      ledger: "Discount",
      description: "Discount",
      amount: -totalCombinedDiscount
    });
  }

  if (returnData.igst_amount > 0) {
    otherLedger.push({
      typeOfLedger: "IGST",
      ledger: "IGST",
      description: "IGST",
      amount: parseFloat(returnData.igst_amount)
    });
  }
  if (returnData.cgst_amount > 0) {
    otherLedger.push({
      typeOfLedger: "CGST",
      ledger: "CGST",
      description: "CGST",
      amount: parseFloat(returnData.cgst_amount)
    });
  }
  if (returnData.sgst_amount > 0) {
    otherLedger.push({
      typeOfLedger: "SGST",
      ledger: "SGST",
      description: "SGST",
      amount: parseFloat(returnData.sgst_amount)
    });
  }

  // Calculate Final Round Off to match Purchase structure precisely
  // exactTotal should include freight and discount
  const exactTotal = Number(returnData.total_amount || 0) + 
                     FRIGHTAmount - ledgerDiscount +
                     Number(returnData.igst_amount || 0) + 
                     Number(returnData.cgst_amount || 0) + 
                     Number(returnData.sgst_amount || 0);
  const roundedTotal = Math.round(returnData.total_return_amount || exactTotal);
  const roundOffAmount = parseFloat((roundedTotal - exactTotal).toFixed(2));
  
  if (Math.abs(roundOffAmount) >= 0.01) {
    otherLedger.push({
      typeOfLedger: "OTHER",
      ledger: "Round Off",
      description: "Round Off",
      amount: roundOffAmount
    });
  }

  return {
    company: import.meta.env.VITE_TALLY_COMPANY_ID || '',
    amount: roundedTotal,
    invoiceType: 'goods',
    voucherType: 'Retail Debit Note',
    isOptional: false,
    invoiceNumber: returnData.original_po?.invoice_number || returnData.original_po?.po_number || '',
    debitNoteNumber: returnData.return_number || '',
    debitNoteDate: formatDate(returnData.return_date),
    dueDate: formatDate(returnData.return_date),
    conversionRate: { rate: "" },
    placeOfSupply: 'Rajasthan',
    customer: (() => {
      const v = returnData.vendors || returnData.vendor;
      if (!v) return "";
      return v.vendor_code ? `${v.vendor_code} ${v.name}` : v.name;
    })(),
    customerGst: returnData.vendors?.gstin || '',
    items: tallyItems.map(item => ({ ...item, ledger: "Retail Purchase" })),
    additionalItems: [],
    otherLedger: otherLedger,
    referenceNumber: returnData.original_po?.invoice_number || returnData.original_po?.po_number || '',
    referenceDate: "",
    otherReference: '',
    purchaseOrderNumber: returnData.original_po?.invoice_number || returnData.original_po?.po_number || '',
    purchaseOrderDate: "",
    termsOfPayment: '',
    deliveryDocNo: '',
    deliveryDocDate: "",
    dispatchDocDate: "",
    dispatchedDocNumber: '',
    dispatchedThrough: '',
    destination: '',
    termsOfDelivery: '',
    vesselFlightNo: '',
    billEntryNo: '',
    billEntryDate: "",
    portCode: '',
    portLoading: '',
    portDischarge: '',
    countryTo: '',
    placeOfReceiptByShipper: '',
    generateEwayBill: false,
    forceCreateInvoice: false,
    pincodeConsignor: "",
    pincodeConsignee: "",
    eWayBillNo: '',
    Date: "",
    distance: 0,
    dispatchFrom: '',
    shipTo: '',
    mode: '',
    transporterName: '',
    transporterId: '',
    vehicleNo: '',
    airWayNo: "",
    narration: returnData.notes || returnData.reason || '',
    termsAndCondition: ''
  };
}

export async function generateSalesReturnTallyExportData(returnData: any): Promise<any> {
    const rawItems = returnData.items || returnData.sales_invoice_items || [];
    
    // ANCHOR (v1.8): Total-First Reconstruction
    // We treat the stored DB Total as the absolute source of truth for netPayable.
    // We then infer Charges and Discounts based on the gap between Items and Total.
    
    const netPayable = Math.round(resolveTotalAmount(returnData));
    
    // 1. Calculate Item Benchmarks

    const totalItemsReturnIncl = rawItems.reduce((acc: number, it: any) => acc + Math.abs(parseFloat(it.return_amount || 0)), 0);
    
    // 2. Resolve Charges (Inferred if not explicit)
    let chargesTotal = Math.max(
        Math.abs(parseFloat(returnData.additional_charges_total_returned || 0)),
        Math.abs(parseFloat(returnData.return_charges || 0))
    );
    
    // HEURISTIC: If netPayable is significantly higher than items, the gap MUST be charges.
    const inferredCharges = netPayable - totalItemsReturnIncl;
    if (inferredCharges > 0.01 && chargesTotal < 0.01) {
        chargesTotal = inferredCharges;
    }
    
    // 3. (Removed Discount Resolution since we use final discounted value)
    // 4. Breakdown Charges
    let addlBase = Math.abs(parseFloat(returnData.additional_charges_returned || 0));
    let addlGst  = Math.abs(parseFloat(returnData.additional_charges_gst_returned || 0));
    if (chargesTotal > 0 && addlBase === 0) {
        // Assume 18% GST fallback on charges
        addlBase = chargesTotal / 1.18;
        addlGst  = chargesTotal - addlBase;
    }

    // 5. Item Mapping (Using Final Return Amount matching Sales logic)
    let totalItemGst = 0;
    const items = rawItems.map((item: any) => {
        const qty = item.quantity || 1;
        const returnAmtIncl = Math.abs(parseFloat(item.return_amount || 0));
        const gstPerc = resolveItemGstPercentage(item);
        const gstFactor = 1 + (gstPerc / 100);

        const exclAmount = returnAmtIncl / gstFactor;
        const exclRate = exclAmount / qty;
        
        const finalRate = parseFloat(exclRate.toFixed(2));
        const finalAmount = parseFloat((finalRate * qty).toFixed(2));
        
        totalItemGst += (returnAmtIncl - (finalRate * qty));

        const pItemRaw = item.product_item || item.product_items;
        const pItem = Array.isArray(pItemRaw) ? pItemRaw[0] : pItemRaw;
        const pGroup = pItem?.product_group || pItem?.product_groups;
        
        return {
            name: getCleanItemName(item),
            ledger: "Retail Sales B2C",
            hsn: item.hsn_code || pGroup?.hsn_code || '',
            quantity: qty,
            rate: finalRate,
            tax: gstPerc,
            discount: 0, 
            godown: "Retail Store",
            amount: finalAmount,
            uqc: "PCS",
            cess: null,
            description: item.barcode_8digit || null
        };
    });

    const otherLedger = [];

    // Additional Charges
    if (chargesTotal > 0.005) {
        otherLedger.push({ 
            typeOfLedger: "OTHER", 
            ledger: "Additional Charges", 
            description: "Additional Charges (Excl. GST) - Return", 
            amount: parseFloat(addlBase.toFixed(2)) 
        });
    }

    // Taxes
    const finalGst = totalItemGst + addlGst;
    const isIGST = returnData.gst_type === 'IGST';

    if (isIGST) {
        if (finalGst > 0.005) otherLedger.push({ typeOfLedger: "IGST", ledger: "Igst", description: "IGST", amount: parseFloat(finalGst.toFixed(2)) });
    } else {
        const halfGst = parseFloat((finalGst / 2).toFixed(2));
        if (halfGst > 0.005) {
            otherLedger.push({ typeOfLedger: "CGST", ledger: "Cgst", description: "CGST", amount: halfGst });
            otherLedger.push({ typeOfLedger: "SGST", ledger: "Sgst", description: "SGST", amount: halfGst });
        }
    }

    // Balancing Round Off
    const itemsTotal = items.reduce((sum: number, it: any) => sum + it.amount, 0);
    const otherLedgerTotal = otherLedger.reduce((sum: number, l: any) => sum + l.amount, 0);
    const roundOff = parseFloat((netPayable - (itemsTotal + otherLedgerTotal)).toFixed(2));

    if (Math.abs(roundOff) >= 0.01) {
        otherLedger.push({ typeOfLedger: "OTHER", ledger: "Round Off", description: "Round Off", amount: roundOff });
    }

    // Determine the main party ledger and reconciliation strategy
    // Strategy: If ANY item was 'on_approval' OR if no credit coupon was issued (standard for approval returns)
    const hasApprovalItems = rawItems.some((it: any) => it.on_approval === true || String(it.on_approval) === 'true');
    const isNoCouponReturn = !returnData.credit_coupon_no && Math.abs(netPayable) > 0;
    
    const isApprovalStrategy = hasApprovalItems || isNoCouponReturn;

    const mainPartyLedger = "Retail sales return b2c";
    const refType = isApprovalStrategy ? "Agst Ref" : "New Ref";
    const refName = isApprovalStrategy ? (returnData.invoice_number || returnData.return_number) : returnData.return_number;

  return {
    company: import.meta.env.VITE_TALLY_COMPANY_ID || '',
    amount: netPayable,
    invoiceType: 'goods',
    voucherType: 'Retail Credit Note',
    isOptional: false,
    creditNoteNumber: returnData.return_number || '',
    invoiceNumber: returnData.invoice_number || '',
    creditNoteDate: formatDate(returnData.return_date),
    dueDate: formatDate(returnData.return_date),
    conversionRate: { rate: "" },
    placeOfSupply: "Rajasthan",
    customer: mainPartyLedger,
    customerGst: "",
    consignee: mainPartyLedger,
    consigneeGst: "",
    items: items,
    additionalItems: [],
    otherLedger: otherLedger,
    referenceNumber: "",
    referenceDate: "",
    otherReference: "",
    purchaseOrderNumber: "",
    purchaseOrderDate: "",
    termsOfPayment: "",
    deliveryDocNo: "",
    deliveryDocDate: "",
    dispatchedDocNumber: "",
    dispatchedThrough: "",
    destination: "",
    termsOfDelivery: "",
    egmNo: "",
    shippingBillNumber: "",
    shippingBillDate: "",
    portCode: "",
    portLoading: "",
    portDischarge: "",
    countryTo: "",
    placeOfReceiptByShipper: "",
    generateEwayBill: false,
    forceCreateInvoice: false,
    pincodeConsignor: "",
    pincodeConsignee: "",
    eWayBillNo: "",
    Date: "",
    distance: 0,
    dispatchFrom: "",
    shipTo: "",
    mode: "",
    transporterName: "",
    transporterId: "",
    vehicleNo: "",
    airWayNo: "",
    generateEInvoice: false,
    einvoicedispatchFrom: "",
    einvoiceshipTo: "",
    narration: `name: ${returnData.customer_name} | mobile: ${returnData.customer_mobile} |  Sales Return - ${returnData.return_number} | Reason: ${returnData.return_reason || 'N/A'}`,
    termsAndCondition: "",
    BillAllocation: [
      {
        typeOfRef: refType,
        name: refName,
        amount: netPayable,
        billDueDate: formatDate(returnData.return_date),
      }
    ]
  };
}

export async function mapPurchaseToAccountsNTax(purchaseOrderData: any): Promise<any> {
    let totalCgstAmount = 0;
    let totalSgstAmount = 0;
    let totalIgstAmount = 0;
    
    const isInterState = purchaseOrderData.gst_type === 'IGST' || 
                         (purchaseOrderData.place_of_supply && purchaseOrderData.vendor?.state_code && 
                          purchaseOrderData.place_of_supply !== purchaseOrderData.vendor?.state_code);

    const totalItemsRawCost = (purchaseOrderData.purchase_items || []).reduce((sum: number, item: any) => {
        const qty = item.quantity || 0;
        const rate = parseFloat(item.cost_per_item || 0);
        return sum + parseFloat((qty * rate).toFixed(2));
    }, 0);
    const ledgerDiscount = parseFloat(purchaseOrderData.ledger_discount || 0);
    // Discount ratio to apply to each item's taxable value
    const discountRatio = totalItemsRawCost > 0 ? (totalItemsRawCost - ledgerDiscount) / totalItemsRawCost : 1;

    const items = (purchaseOrderData.purchase_items || []).map((item: any) => {
        const qty = item.quantity || 0;
        const rate = parseFloat(item.cost_per_item || 0);
        const rawAmount = parseFloat((qty * rate).toFixed(2));
        // Proportion each item's share of the raw items total onto the discounted taxable amount
        const itemTaxable = rawAmount * discountRatio;
        
        let tax = 0;
        if (item.gst_logic === 'AUTO_5_18') {
            // Match UI logic: 5% if MRP < 2500, else 18%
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

        const finalRate = parseFloat(rate.toFixed(2));
        const finalAmount = parseFloat((finalRate * qty).toFixed(2));

        return {
            name: getCleanItemName(item),
            ledger: "Retail Purchase",
            hsn: item.hsn_code || item.product_group?.hsn_code || item.product_groups?.hsn_code || '',
            quantity: qty,
            rate: finalRate,
            tax: tax,
            discount: 0,
            godown: "Retail Store",
            amount: finalAmount, // Keep raw taxable amount per item? Or use itemTaxable? 
            // AccountsNTax typically expects item.amount to be the taxable value BEFORE global discount, 
            // and the discount to be a separate ledger entry. But we want the TAX to match the UI.
            // If the UI calculates tax on the discounted amount, we must do the same.
            uqc: "PCS",
            cess: null,
            description: null
        };
    });

    const otherLedger = [];

    // 1. Calculate FRIGHT and its tax first
    const FRIGHTAmount = parseFloat(purchaseOrderData.ledger_freight || 0);
    const FRIGHTGstRate = parseFloat(purchaseOrderData.ledger_freight_gst_rate || 0);
    let freightCgst = 0;
    let freightSgst = 0;
    let freightIgst = 0;

    if (FRIGHTAmount > 0) {
        // FRIGHT comes first in the array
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
    
    // 2. Add Ledger Discount if present
    if (ledgerDiscount > 0) {
        otherLedger.push({ typeOfLedger: "OTHER", ledger: "Discount", description: "Ledger Discount", amount: -ledgerDiscount });
    }

    // 3. Add CGST / SGST / IGST (merged with freight tax)
    const manualGstStr = purchaseOrderData.manual_gst_amount;
    const manualGst = (manualGstStr !== null && manualGstStr !== undefined && String(manualGstStr).trim() !== '')
        ? parseFloat(manualGstStr)
        : null;

    let finalCgst = 0;
    let finalSgst = 0;
    let finalIgst = 0;

    if (manualGst !== null && !isNaN(manualGst)) {
        if (isInterState) {
            finalIgst = manualGst;
        } else {
            finalCgst = parseFloat((manualGst / 2).toFixed(2));
            finalSgst = parseFloat((manualGst - finalCgst).toFixed(2));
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

    // 4. Calculate Final Round Off
    const itemsRawTotal = totalItemsRawCost;
    const exactTotal = itemsRawTotal + FRIGHTAmount - ledgerDiscount + finalCgst + finalSgst + finalIgst;
    
    // FORCE the total to match the database's purchase_order total_amount to prevent ANY discrepancy in Tally
    const poTotalAmount = Math.round(parseFloat(purchaseOrderData.total_amount || 0));
    const roundedTotal = poTotalAmount > 0 ? poTotalAmount : Math.round(exactTotal);
    
    // Any difference goes to Round Off (including differences caused by manual_gst_amount overriding item taxes)
    const roundOffAmount = parseFloat((roundedTotal - exactTotal).toFixed(2));

    if (Math.abs(roundOffAmount) >= 0.01) {
        otherLedger.push({ 
            typeOfLedger: "OTHER", 
            ledger: "Round Off", 
            description: "Round Off", 
            amount: roundOffAmount 
        });
    }

    // The total_amount on the PO should now match our rounded total exactly
    const totalAmount = roundedTotal;

    return {
        company: import.meta.env.VITE_TALLY_COMPANY_ID || '',
        amount: totalAmount,
        invoiceType: "goods",
        voucherType: "Retail Purchase",
        isOptional: false,
        invoiceNumber: purchaseOrderData.po_number || purchaseOrderData.order_number || `PUR-${Date.now()}`,
        // invoiceDate = the date you created the purchase in your system (Tally voucher date)
        invoiceDate: formatDate(purchaseOrderData.order_date || purchaseOrderData.created_at),
        supplierInvoiceNo: purchaseOrderData.invoice_number || "",
        // supplierInvoiceDate = the date on the vendor's paper bill (supplier invoice date)
        supplierInvoiceDate: purchaseOrderData.vendor_invoice_date ? formatDate(purchaseOrderData.vendor_invoice_date) : formatDate(purchaseOrderData.order_date),
        dueDate: formatDate(purchaseOrderData.vendor_invoice_date || purchaseOrderData.order_date),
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
        purchaseOrderDate: "",
        termsOfPayment: "",
        deliveryDocNo: "",
        deliveryDocDate: "",
        dispatchDocDate: "",
        dispatchedDocNumber: "",
        dispatchedThrough: "",
        destination: "",
        termsOfDelivery: "",
        vesselFlightNo: "",
        billEntryNo: "",
        billEntryDate: "",
        portCode: "",
        portLoading: "",
        portDischarge: "",
        countryTo: "",
        placeOfReceiptByShipper: "",
        generateEwayBill: false,
        forceCreateInvoice: false,
        pincodeConsignor: "",
        pincodeConsignee: "",
        eWayBillNo: "",
        Date: "",
        distance: 0,
        dispatchFrom: "",
        shipTo: "",
        mode: "",
        transporterName: "",
        transporterId: "",
        vehicleNo: "",
        airWayNo: "",
        narration: "",
        termsAndCondition: ""
    };
}



const resolveTotalAmount = (data: any): number => {
    return Math.abs(parseFloat(
        data.net_payable || 
        data.total_amount || 
        data.total_return_amount || 
        data.grand_total || 
        data.amount || 
        data.total ||
        0
    ));
};

export async function mapSalesToAccountsNTax(invoiceData: any): Promise<any> {
    const rawItems = invoiceData.items || invoiceData.invoice_items || invoiceData.sales_invoice_items || [];
    
    // Resolve Components
    const totalLinesMrpIncl = rawItems.reduce((acc: number, it: any) => acc + (resolveItemMrp(it) * (it.quantity || 1)), 0);
    const charges = resolveAdditionalCharges(invoiceData);
    const totalChargesIncl = charges.total;
    // EXACT DISCOUNT DETERMINATION (Isolate from Round-Off)
    const totalItemDisc = rawItems.reduce((acc: number, it: any) => acc + (parseFloat(it.discount || 0) * (it.quantity || 1)), 0);
    const explicitHeaderDiscounts = Number(invoiceData.voucher_discount || 0) + Number(invoiceData.special_discount || 0) + Number(invoiceData.loyalty_redemption_amount || 0);
    
    // ANCHOR (v1.5): Refined Effective Discount Calculation
    // We only assume headers are 'Already Distributed' if the item discounts actually MATCH the headers.
    const headerAlreadyDistributed = explicitHeaderDiscounts > 0 && totalItemDisc >= explicitHeaderDiscounts * 0.99;
    
    let totalEffectiveDiscountIncl = headerAlreadyDistributed ? totalItemDisc : (totalItemDisc + explicitHeaderDiscounts);

    // Final Safety: If both reconstructed components are zero, the total discount MUST be zero.
    if (totalItemDisc < 0.01 && explicitHeaderDiscounts < 0.01) {
        totalEffectiveDiscountIncl = 0;
    }

    // ANCHOR (v1.8): True DB Gross vs Reconstructed Gross
    // We previously used `reconstructedTotal` here, but some historical invoices in the database 
    // were saved with corrupted `net_payable` values (e.g. missing item-level discount subtraction).
    // Because the "Sales Summary Report" uses the DB's `net_payable` + `returnsAmt` to calculate Gross Sales,
    // we MUST use exactly the same logic here so the Tally Sync total perfectly matches the Sales Summary UI.
    const dbNetPayable = Math.round(parseFloat(invoiceData.net_payable || 0));
    const returnsAmt = (invoiceData.sales_returns || []).reduce((s: number, r: any) => s + Math.round(Number(r.total_return_amount) || 0), 0);
    const dbGrossTotal = dbNetPayable + returnsAmt;
    
    const reconstructedTotal = Math.round(totalLinesMrpIncl + totalChargesIncl - totalEffectiveDiscountIncl);
    let netPayable = dbGrossTotal > 0 ? dbGrossTotal : reconstructedTotal;

    // Additional Charges Breakdown
    let addlBase = charges.base;
    let addlGst = charges.gst;
    if (totalChargesIncl > 0 && addlBase === 0) {
        addlBase = totalChargesIncl / 1.18;
        addlGst = totalChargesIncl - addlBase;
    }

    // Item Mapping (Exclusive)
    let totalItemGst = 0;
    let totalDiscountExcl = 0;
    let totalDiscountGst = 0;

    const items = rawItems.map((item: any) => {
        const qty = item.quantity || 1;
        const mrpIncl = resolveItemMrp(item);
        const itemDiscIncl = parseFloat(item.discount || 0); // ANCHOR: Incorporate Item-level Discount into the Rate
        const settledIncl = mrpIncl - itemDiscIncl;
        
        const gstPerc = resolveItemGstPercentage(item);
        const gstFactor = 1 + (gstPerc / 100);

        const exclRate = settledIncl / gstFactor;
        
        const finalRate = parseFloat(exclRate.toFixed(2));
        const finalAmount = parseFloat((finalRate * qty).toFixed(2));
        
        totalItemGst += (settledIncl - exclRate) * qty;

        const pItemRaw = item.product_item || item.product_items;
        const pItem = Array.isArray(pItemRaw) ? pItemRaw[0] : pItemRaw;
        const pGroup = pItem?.product_group || pItem?.product_groups;
        
        return {
            name: getCleanItemName(item),
            ledger: "Retail Sales B2C",
            hsn: item.hsn_code || pGroup?.hsn_code || '',
            quantity: qty,
            rate: finalRate,
            tax: gstPerc,
            discount: 0, 
            godown: "Retail Store",
            amount: finalAmount,
            uqc: "PCS",
            cess: null,
            description: item.barcode_8digit || null
        };
    });

    // Finalize implied discount breakdown (ONLY for remaining header discounts not already in item lines)
    const remainingDiscountIncl = Math.max(0, totalEffectiveDiscountIncl - totalItemDisc);
    if (remainingDiscountIncl > 0.005) {
        const dominantGstFactor = items.length > 0 ? (1 + (items[0].tax / 100)) : 1.12;
        totalDiscountExcl = remainingDiscountIncl / dominantGstFactor;
        totalDiscountGst = remainingDiscountIncl - totalDiscountExcl;
    }

    const otherLedger = [];

    // Additional Charges
    if (totalChargesIncl > 0.005) {
        otherLedger.push({ 
            typeOfLedger: "OTHER", 
            ledger: "Additional Charges", 
            description: "Additional Charges (Excl. GST)", 
            amount: parseFloat(addlBase.toFixed(2)) 
        });
    }

    // Discount
    if (totalDiscountExcl > 0.005) {
        otherLedger.push({ 
            typeOfLedger: "OTHER", 
            ledger: "Retail discount", 
            description: "Discount (Excl. GST)", 
            amount: -parseFloat(totalDiscountExcl.toFixed(2)) 
        });
    }

    // GST
    const finalGst = totalItemGst - totalDiscountGst + addlGst;
    const isIGST = invoiceData.gst_type === 'IGST';

    if (isIGST) {
        if (finalGst > 0.005) otherLedger.push({ typeOfLedger: "IGST", ledger: "Igst", description: "IGST", amount: parseFloat(finalGst.toFixed(2)) });
    } else {
        const halfGst = parseFloat((finalGst / 2).toFixed(2));
        if (halfGst > 0.005) {
            otherLedger.push({ typeOfLedger: "CGST", ledger: "Cgst", description: "CGST", amount: halfGst });
            otherLedger.push({ typeOfLedger: "SGST", ledger: "Sgst", description: "SGST", amount: halfGst });
        }
    }

    // Balancing Round Off
    const itemsTotal = items.reduce((sum: number, it: any) => sum + it.amount, 0);
    const otherLedgerTotal = otherLedger.reduce((sum: number, l: any) => sum + l.amount, 0);
    const roundOff = parseFloat((netPayable - (itemsTotal + otherLedgerTotal)).toFixed(2));

    if (Math.abs(roundOff) >= 0.01) {
        otherLedger.push({ typeOfLedger: "OTHER", ledger: "Round Off", description: "Round Off", amount: roundOff });
    }

    const retailCustomer = "Retail Counter Sales B2C";
    const recordDate = formatDate(invoiceData.invoice_date || invoiceData.created_at);

    return {
        company: import.meta.env.VITE_TALLY_COMPANY_ID || '',
        amount: netPayable,
        totalAmount: netPayable,
        invoiceType: "goods",
        voucherType: "Retail Sales",
        isOptional: false,
        invoiceNumber: invoiceData.invoice_number || `SAL-${Date.now()}`,
        invoiceDate: recordDate,
        dueDate: recordDate,
        conversionRate: { rate: "" },
        placeOfSupply: "Rajasthan",
        customer: retailCustomer,
        customerGst: "",
        consignee: retailCustomer,
        consigneeGst: "",
        items: items,
        narration: ` Name: ${invoiceData.customer_name || ''}, Mobile: ${invoiceData.customer_mobile || ''}, `,
        additionalItems: [],
        otherLedger: otherLedger,
        BillAllocation: [
          {
            typeOfRef: "New Ref",
            name: invoiceData.invoice_number || "date",
            amount: netPayable,
            billDueDate: recordDate,
          }
        ],
        referenceNumber: "",
        referenceDate: "",
        otherReference: "",
        purchaseOrderNumber: "",
        purchaseOrderDate: "",
        termsOfPayment: "",
        deliveryDocNo: "",
        deliveryDocDate: "",
        dispatchedDocNumber: "",
        dispatchedThrough: "",
        destination: "",
        termsOfDelivery: "",
        egmNo: "",
        shippingBillNumber: "",
        shippingBillDate: "",
        portCode: "",
        portLoading: "",
        portDischarge: "",
        countryTo: "",
        placeOfReceiptByShipper: "",
        generateEwayBill: false,
        forceCreateInvoice: false,
        pincodeConsignor: "",
        pincodeConsignee: "",
        eWayBillNo: "",
        Date: "",
        distance: 0,
        dispatchFrom: "",
        shipTo: "",
        mode: "",
        transporterName: "",
        transporterId: "",
        vehicleNo: "",
        airWayNo: "",
        generateEInvoice: false,
        einvoicedispatchFrom: "",
        einvoiceshipTo: "",
        termsAndCondition: ""
    };
}

export async function mapInvoiceToReceipt(invoice: any, companyId: string, globalOrderMap?: Record<string, string>): Promise<any> {
    // ANCHOR (v2.0): Force reconstruction of the ORIGINAL net payable to ensure 
    // compatibility with Tally's expectation of matching Sale and Receipt totals.
    const amount = getInvoiceOriginalNetPayable(invoice);
    const date = formatDate(invoice.invoice_date);

    // ANCHOR (v2.1): Calculate Net Ratio to correct MRP-based Approval amounts in old invoices
    const rawItems = invoice.items || invoice.invoice_items || invoice.sales_invoice_items || [];
    const totalLinesMrp = rawItems.reduce((acc: number, it: any) => acc + (resolveItemMrp(it) * (it.quantity || 1)), 0);
    const charges = resolveAdditionalCharges(invoice);
    const netPayableWithoutCharges = amount - charges.total;
    const netRatio = totalLinesMrp > 0 ? (netPayableWithoutCharges / totalLinesMrp) : 1;

    const paymentDetails = (Array.isArray(invoice.payment_details) && invoice.payment_details.length > 0 ? invoice.payment_details : [
        { mode: invoice.payment_mode || 'Cash', amount: amount }
    ]).map((pd: any) => {
        const mode = String(pd.mode || '').toLowerCase();
        let pdAmt = parseFloat(pd.amount || 0);
        // If approval amount is suspiciously high (e.g. > net payable), it's likely an old MRP-based value
        if (mode.includes('approval') && (pdAmt > amount || pdAmt > (totalLinesMrp * 0.9))) {
            pdAmt = pdAmt * netRatio;
        }
        return { ...pd, amount: pdAmt };
    });

    let totalPaid = paymentDetails.reduce((sum: number, pd: any) => sum + Math.round(parseFloat(pd.amount || 0)), 0);
    
    // Safety: Tally expects the Receipt total to perfectly match the Sale total.
    // We must balance the payment details up to the full amount for ALL invoices,
    // ensuring a receipt is always generated even if the frontend missed the payment status.
    if (totalPaid < amount) {
        const diff = amount - totalPaid;
        if (paymentDetails.length > 0) {
            paymentDetails[0].amount = parseFloat(paymentDetails[0].amount || 0) + diff;
        } else {
            paymentDetails.push({ mode: 'Cash', amount: diff });
        }
        totalPaid = paymentDetails.reduce((sum: number, pd: any) => sum + Math.round(parseFloat(pd.amount || 0)), 0);
    }

    // ANCHOR (v2.1): The settlement amount MUST be the total actual payment.
    // If it's a partial payment, Tally clears only what was paid.
    const settlementAmount = totalPaid;

    // Safety fallback: if no payments exist, don't generate a receipt
    if (settlementAmount <= 0) return null;

    const partyDetail: any[] = [
        {
            ledger: "Retail Counter Sales B2C",
            entryAmount: settlementAmount,
            transactionType: "credit",
            BillAllocation: [
                {
                    typeOfRef: "Agst Ref",
                    name: invoice.invoice_number,
                    billDueDate: date,
                    amount: settlementAmount,
                    transactionType: "credit"
                }
            ]
        }
    ];

    paymentDetails.forEach((pd: any) => {
        const mode = String(pd.mode || '').toLowerCase();
        const pdAmt = Math.round(parseFloat(pd.amount || 0));
        if (pdAmt <= 0) return;

        if (mode.includes('advance')) {
            const apps = invoice.advance_applications || [];
            const app = Array.isArray(apps) ? apps.find((a: any) => Math.abs(parseFloat(a.amount_applied || 0) - pdAmt) < 1) || apps[0] : apps;
            
            // Centralized resolution to ensure perfect matching
            const refName = resolveAdvanceRefName(app?.advance, invoice, pd, globalOrderMap);
            
            partyDetail.push({
                ledger: "Retail Advance B2C",
                entryAmount: pdAmt,
                transactionType: "debit",
                BillAllocation: [
                    {
                        typeOfRef: "Agst Ref",
                        name: refName,
                        billDueDate: date,
                        amount: pdAmt,
                        transactionType: "debit"
                    }
                ]
            });
        } else if (mode.includes('coupon') || mode.includes('return') || mode.includes('credit note')) {
            // Robustly find return number from nested applications
            let returnNum = "COUPON";
            const apps = (invoice.coupon_applications || []).concat(invoice.credit_note_applications || []);
            const app = Array.isArray(apps) ? apps.find((a: any) => Math.abs(parseFloat(a.amount_applied || 0) - pdAmt) < 1) || apps[0] : apps;
            
            if (app?.coupon?.coupon_no) returnNum = app.coupon.coupon_no;
            else if (app?.credit_note?.return_number) returnNum = app.credit_note.return_number;
            else if (pd.reference || pd.coupon_no || pd.return_number) returnNum = pd.reference || pd.coupon_no || pd.return_number;
            else returnNum = invoice.sales_return_number || invoice.return_number || returnNum;

            const refName = returnNum;
            partyDetail.push({
                ledger: "Retail Credit Coupon B2C",
                entryAmount: pdAmt,
                transactionType: "debit",
                BillAllocation: [
                    {
                        typeOfRef: "Agst Ref",
                        name: refName,
                        billDueDate: date,
                        amount: pdAmt,
                        transactionType: "debit"
                    }
                ]
            });
        } else {
            let ledgerName = "Retail Cash";
            let billAllocation: any[] = [];
            const m = mode.toLowerCase();
            
            if (m.includes('approval')) {
                ledgerName = "Retail Pending B2C";
                billAllocation = [
                    {
                        typeOfRef: "New Ref",
                        name: invoice.invoice_number,
                        billDueDate: date,
                        amount: pdAmt,
                        transactionType: "debit"
                    }
                ];
            } else if (m.includes('card')) {
                ledgerName = "Retail Card";
            } else if (m.includes('upi') || m.includes('g-pay') || m.includes('paytm') || m.includes('phonepe') || m.includes('gpay')) {
                ledgerName = "Retail UPI";
            } else if (m.includes('cheque')) {
                ledgerName = "Retail Cheque";
            } else if (m.includes('bank') || m.includes('transfer')) {
                ledgerName = "Retail Bank Transfer";
            }
            
            partyDetail.push({
                ledger: ledgerName,
                entryAmount: pdAmt,
                transactionType: "debit",
                BillAllocation: billAllocation
            });
        }
    });

    const balanceDue = amount - totalPaid;

    // Handle Pending Balance by moving it to "Pending Retail B2C" ledger
    if (balanceDue > 0.01) {
        partyDetail.push({
            ledger: "Retail Pending B2C",
            entryAmount: balanceDue,
            transactionType: "debit",
            BillAllocation: [
                {
                    typeOfRef: "New Ref",
                    name: invoice.invoice_number,
                    billDueDate: date,
                    amount: balanceDue,
                    transactionType: "debit"
                }
            ]
        });
    }
    let narration = `Receipt for Invoice #${invoice.invoice_number}`;
    if (balanceDue > 0.01) {
        narration += ` | Balance Due: ₹${balanceDue.toFixed(2)}`;
    }

    return {
        company: companyId,
        amount: amount,
        voucherType: "Retail Sales Receipt",
        isOptional: false,
        voucherNumber: invoice.invoice_number + "-R",
        date: date,
        partyDetail: partyDetail,
        narration: narration,
        termsAndCondition: ""
    };
}

function resolveAdvanceRefName(advance: any, invoice?: any, pd?: any, globalOrderMap?: Record<string, string>): string {
    // Helper: Given any string candidate, check if it's a receipt number (SOA...)
    // and if so, upgrade it to an Order Number via the global map.
    const resolve = (candidate: string | undefined | null): string | null => {
        if (!candidate) return null;
        const trimmed = String(candidate).trim();
        if (!trimmed) return null;
        // If we have a global map and this candidate is in it, it's a receipt number — upgrade it
        if (globalOrderMap && globalOrderMap[trimmed]) return globalOrderMap[trimmed];
        return trimmed;
    };

    // 1. Try direct order number from all possible nested locations
    const directOrderNum =
        invoice?.salesOrder?.order_number ||
        invoice?.sales_order?.order_number ||
        invoice?.sales_orders?.order_number ||
        invoice?.sales_order_number ||
        invoice?.order_number ||
        invoice?.order_no ||
        invoice?.sales_order_no ||
        advance?.salesOrder?.order_number ||
        advance?.sales_order?.order_number ||
        advance?.sales_orders?.order_number ||
        advance?.order_number ||
        (invoice?.advance_applications || []).find((a: any) => a.advance?.salesOrder?.order_number)?.advance?.salesOrder?.order_number ||
        (invoice?.advance_applications || []).find((a: any) => a.advance?.sales_order?.order_number)?.advance?.sales_order?.order_number;

    if (directOrderNum) return String(directOrderNum).trim();

    // 2. Try to find a receipt number from advance or payment detail, then upgrade via global map
    const receiptCandidates = [
        advance?.receipt_number,
        advance?.voucher_number,
        advance?.id,
        pd?.reference,
        pd?.receipt_number,
        pd?.external_no,
        pd?.order_no,
        pd?.order_number,
    ];

    for (const candidate of receiptCandidates) {
        const resolved = resolve(candidate);
        if (resolved) return resolved;
    }

    // 3. Last ditch fallback - use a placeholder rather than the invoice number
    return "ADVANCE";
}

export async function mapOrderAdvanceToReceipt(advance: any, companyId: string, globalOrderMap?: Record<string, string>): Promise<any> {
    const amount = Math.round(parseFloat(advance.amount || 0));
    const date = formatDate(advance.created_at || advance.payment_date);
    
    // Centralized resolution to ensure perfect matching
    const refName = resolveAdvanceRefName(advance, null, null, globalOrderMap);
    console.log('+++++refName for the ref number+++', refName);
    
    const partyDetail = [
        {
            ledger: "Retail Advance B2C",
            entryAmount: amount,
            transactionType: "credit", // Swapped to credit for liability increase
            BillAllocation: [
                {
                    typeOfRef: "New Ref",
                    name: refName,
                    billDueDate: date,
                    amount: amount,
                    transactionType: "credit" // Matches entry
                }
            ] 
        }
    ];

    let ledgerName = "Retail Cash";
    const m = (advance.payment_mode || '').toLowerCase();
    if (m.includes('card')) {
        ledgerName = "Retail Card";
    } else if (m.includes('upi') || m.includes('g-pay') || m.includes('paytm') || m.includes('phonepe') || m.includes('gpay')) {
        ledgerName = "Retail UPI";
    } else if (m.includes('cheque')) {
        ledgerName = "Retail Cheque";
    } else if (m.includes('bank') || m.includes('transfer')) {
        ledgerName = "Retail Bank Transfer";
    }
    
    partyDetail.push({
        ledger: ledgerName,
        entryAmount: amount,
        transactionType: "debit", // Swapped to debit for cash receipt
        BillAllocation: []
    });

    return {
        company: companyId,
        amount: amount,
        voucherType: "Retail Order Receipt",
        isOptional: false,
        voucherNumber: advance.receipt_number || advance.id,
        date: date,
        partyDetail: partyDetail,
        narration: `Advance for Order #${resolveAdvanceRefName(advance)}   via ${advance.payment_mode}`, // Standardized narration
        termsAndCondition: ""
    };
}

export async function mapReturnCouponToReceipt(returnData: any, companyId: string, actualCouponAmount: number | null = null): Promise<any> {
    const totalAmount = Math.round(parseFloat(returnData.total_return_amount || 0));
    const date = formatDate(returnData.return_date);
    
    // Strategy: 
    // If it's an approval return (no coupon), we reconcile the full amount against 'Retail Pending B2C'
    // If there is a coupon, the return amount is split: 
    // - actualCouponAmount goes to 'Retail Credit Coupon B2C'
    // - (totalAmount - actualCouponAmount) goes to 'Retail Pending B2C' to offset the original invoice's pending balance
    const isApproval = !returnData.credit_coupon_no;
    
    // Fallback: if actualCouponAmount is not provided, assume the full return amount became a coupon (legacy behavior)
    let couponAmount = isApproval ? 0 : (actualCouponAmount !== null ? Math.round(actualCouponAmount) : totalAmount);
    
    // Safety check: ensure couponAmount never exceeds totalAmount to prevent unbalanced Tally vouchers
    if (couponAmount > totalAmount) couponAmount = totalAmount;
    if (couponAmount < 0) couponAmount = 0;

    let pendingOffsetAmount = totalAmount - couponAmount;

    const refName = returnData.credit_coupon_no || returnData.return_number;
    const invRefName = returnData.invoice_number || returnData.return_number;

    const partyDetail = [
        {
            ledger: "Retail Sales Return B2C",
            entryAmount: totalAmount,
            transactionType: "debit",
            BillAllocation: [
                {
                    typeOfRef: "Agst Ref",
                    name: returnData.return_number,
                    billDueDate: date,
                    amount: totalAmount,
                    transactionType: "debit"
                }
            ]
        }
    ];

    if (couponAmount > 0) {
        partyDetail.push({
            ledger: "Retail Credit Coupon B2C",
            entryAmount: couponAmount,
            transactionType: "credit", 
            BillAllocation: [
                {
                    typeOfRef: "New Ref",
                    name: refName,
                    billDueDate: date,
                    amount: couponAmount,
                    transactionType: "credit"
                }
            ]
        });
    }

    if (pendingOffsetAmount > 0) {
        partyDetail.push({
            ledger: "Retail Pending B2C",
            entryAmount: pendingOffsetAmount,
            transactionType: "credit", 
            BillAllocation: [
                {
                    typeOfRef: "Agst Ref",
                    name: invRefName,
                    billDueDate: date,
                    amount: pendingOffsetAmount,
                    transactionType: "credit"
                }
            ]
        });
    }

    return {
        company: companyId,
        amount: totalAmount,
        voucherType: "Retail Sales Return Receipt",
        isOptional: false,
        voucherNumber: (returnData.credit_coupon_no || returnData.return_number) + "-R",
        date: date,
        partyDetail: partyDetail,
        narration: isApproval 
            ? `Reconciliation for Approval Return #${returnData.return_number} against Invoice #${returnData.invoice_number}`
            : `Credit Coupon Issued against Sales Return #${returnData.return_number}. Coupon: ${returnData.credit_coupon_no}`,
        termsAndCondition: ""
    };
}

export async function mapPaymentReceiptToAccountsNTax(receiptData: any, companyId: string): Promise<any> {
    const amount = Math.round(parseFloat(receiptData.amount_received || 0));
    const date = formatDate(receiptData.receipt_date);
    
    const directPayments = (receiptData.payment_details || [
        { mode: receiptData.payment_mode || 'Cash', amount: amount }
    ]).filter((pd: any) => {
        const mode = String(pd.mode || '').toLowerCase();
        return !mode.includes('advance') && !mode.includes('coupon') && !mode.includes('return') && !mode.includes('credit note');
    });

    const directTotal = directPayments.reduce((sum: number, pd: any) => sum + Math.round(parseFloat(pd.amount || 0)), 0);

    const partyDetail = [
        {
            ledger: "Retail Pending B2C", // Changed from Counter Sales to Pending
            entryAmount: directTotal,
            transactionType: "credit", // Swapped to credit for receipt
            BillAllocation: (receiptData.items || []).map((item: any) => ({
                typeOfRef: "Agst Ref",
                name: item.invoice_number,
                billDueDate: date, 
                amount: Math.round(parseFloat(item.amount_paid || 0)),
                transactionType: "credit"
            }))
        }
    ];

    directPayments.forEach((pd: any) => {
        let ledgerName = "Retail Cash";
        const m = (pd.mode || '').toLowerCase();
        if (m.includes('card')) {
            ledgerName = "Retail Card";
        } else if (m.includes('upi') || m.includes('g-pay') || m.includes('paytm') || m.includes('phonepe') || m.includes('gpay')) {
            ledgerName = "Retail UPI";
        } else if (m.includes('cheque')) {
            ledgerName = "Retail Cheque";
        } else if (m.includes('bank') || m.includes('transfer')) {
            ledgerName = "Retail Bank Transfer";
        }
        
        partyDetail.push({
            ledger: ledgerName,
            entryAmount: Math.round(parseFloat(pd.amount || 0)),
            transactionType: "debit", // Swapped to debit for receipt
            BillAllocation: []
        });
    });

    return {
        company: companyId,
        amount: directTotal,
        voucherType: "Retail Pending Receipt",
        isOptional: false,
        voucherNumber: receiptData.receipt_number,
        date: date,
        partyDetail: partyDetail,
        narration: receiptData.notes || `Payment received via ${receiptData.payment_mode}`,
        termsAndCondition: ""
    };
}

export async function mapDailySalesToAccountsNTax(date: string, invoices: any[], companyId: string): Promise<any> {
    // ANCHOR (v2.0): Force reconstruction for daily aggregates as well
    const totalAmount = invoices.reduce((sum, inv) => sum + getInvoiceOriginalNetPayable(inv), 0);
    const formattedDate = formatDate(date);

    const billAllocations = invoices.map(inv => ({
        typeOfRef: "New Ref",
        name: inv.invoice_number,
        billDueDate: formatDate(inv.invoice_date || date),
        amount: getInvoiceOriginalNetPayable(inv),
        transactionType: "debit"
    }));

    const partyDetail: any[] = [
        {
            ledger: "Retail Counter Sales B2C",
            entryAmount: totalAmount,
            transactionType: "credit", // Corrected to credit for receipt
            BillAllocation: billAllocations.map(ba => ({ ...ba, transactionType: "credit", typeOfRef: "Agst Ref" }))
        }
    ];

    const paymentBreakdown: Record<string, number> = {};
    invoices.forEach(inv => {
        const details = Array.isArray(inv.payment_details) ? inv.payment_details : [];
        
        // ANCHOR (v2.1): Apply same Net Ratio logic to daily aggregates for Approval items
        const invAmount = getInvoiceOriginalNetPayable(inv);
        const invItems = inv.items || inv.invoice_items || inv.sales_invoice_items || [];
        const invTotalMrp = invItems.reduce((acc: number, it: any) => acc + (resolveItemMrp(it) * (it.quantity || 1)), 0);
        const invCharges = resolveAdditionalCharges(inv);
        const invNetRatio = invTotalMrp > 0 ? ((invAmount - invCharges.total) / invTotalMrp) : 1;

        if (details.length > 0) {
            details.forEach((pay: any) => {
                const mode = pay.mode || 'Cash';
                let amt = Number(pay.amount || 0);
                if (String(mode).toLowerCase().includes('approval') && (amt > invAmount || amt > (invTotalMrp * 0.9))) {
                    amt = amt * invNetRatio;
                }
                paymentBreakdown[mode] = (paymentBreakdown[mode] || 0) + amt;
            });
        } else {
            const mode = inv.payment_mode || 'Cash';
            paymentBreakdown[mode] = (paymentBreakdown[mode] || 0) + invAmount;
        }
    });

    Object.entries(paymentBreakdown).forEach(([mode, amt]: [string, any]) => {
        if (amt <= 0) return;
        
        let ledgerName = "Retail Cash";
        let billAllocation: any[] = [];
        const m = mode.toLowerCase();
        
        if (m.includes('approval')) {
            ledgerName = "Retail Pending B2C";
            // For aggregated daily, we don't have a single invoice, so we use the date as reference
            billAllocation = [
                {
                    typeOfRef: "New Ref",
                    name: `AGGR-APPR-${date.replace(/-/g, '')}`,
                    billDueDate: formattedDate,
                    amount: Number(amt.toFixed(2)),
                    transactionType: "debit"
                }
            ];
        } else if (m.includes('card')) {
            ledgerName = "Retail Card";
        } else if (m.includes('upi') || m.includes('g-pay') || m.includes('paytm') || m.includes('phonepe') || m.includes('gpay')) {
            ledgerName = "Retail UPI";
        } else if (m.includes('cheque')) {
            ledgerName = "Retail Cheque";
        } else if (m.includes('bank') || m.includes('transfer')) {
            ledgerName = "Retail Bank Transfer";
        }

        partyDetail.push({
            ledger: ledgerName,
            entryAmount: Number(amt.toFixed(2)),
            transactionType: "debit", // Corrected to debit for receipt
            BillAllocation: billAllocation
        });
    });

    // Handle Aggregate Pending Balance
    const totalPaid = Object.values(paymentBreakdown).reduce((a, b) => a + b, 0);
    const balanceDue = totalAmount - totalPaid;
    if (balanceDue > 0.01) {
        partyDetail.push({
            ledger: "Retail Pending B2C",
            entryAmount: Number(balanceDue.toFixed(2)),
            transactionType: "debit",
            BillAllocation: [
                {
                    typeOfRef: "New Ref",
                    name: `AGGR-REC-${date.replace(/-/g, '')}`,
                    billDueDate: formattedDate,
                    amount: Number(balanceDue.toFixed(2)),
                    transactionType: "debit"
                }
            ]
        });
    }

    return {
        company: companyId,
        amount: totalAmount,
        voucherType: "Retail Sales Receipt",
        isOptional: false,
        voucherNumber: `AGGR-REC-${date.replace(/-/g, '')}`,
        date: formattedDate,
        partyDetail: partyDetail,
        narration: `Daily Aggregated Sales Receipt for ${date}. Total Invoices: ${invoices.length}`,
        termsAndCondition: ""
    };
}

export async function mapDailyReturnsToAccountsNTax(date: string, returns: any[], companyId: string): Promise<any> {
    const totalReturnAmount = returns.reduce((sum, ret) => sum + Number(ret.total_return_amount || 0), 0);
    const formattedDate = formatDate(date);

    const billAllocations = returns.map(ret => ({
        typeOfRef: "Agst Ref", // Changed from New Ref to Agst Ref to clear return balance
        name: ret.return_number || "date",
        billDueDate: formatDate(ret.return_date || date),
        amount: Number(ret.total_return_amount || 0),
        transactionType: "debit" // Matches parent entry
    }));

    const partyDetail: any[] = [
        {
            ledger: "Retail Sales Return B2C",
            entryAmount: totalReturnAmount,
            transactionType: "debit", // Corrected to debit for return settlement
            BillAllocation: billAllocations
        }
    ];

    const paymentBreakdown: Record<string, number> = {};
    returns.forEach(ret => {
        const mode = ret.payment_mode || 'Cash';
        paymentBreakdown[mode] = (paymentBreakdown[mode] || 0) + Number(ret.total_return_amount || 0);
    });

    Object.entries(paymentBreakdown).forEach(([mode, amt]: [string, any]) => {
        if (amt <= 0) return;
        
        let ledgerName = "Retail Cash";
        const m = mode.toLowerCase();
        if (m.includes('card')) {
            ledgerName = "Retail Card";
        } else if (m.includes('upi') || m.includes('g-pay') || m.includes('paytm') || m.includes('phonepe') || m.includes('gpay')) {
            ledgerName = "Retail UPI";
        } else if (m.includes('cheque')) {
            ledgerName = "Retail Cheque";
        } else if (m.includes('bank') || m.includes('transfer')) {
            ledgerName = "Retail Bank Transfer";
        }

        partyDetail.push({
            ledger: ledgerName,
            entryAmount: Number(amt.toFixed(2)),
            transactionType: "credit", // Corrected to credit for cash/bank outflow
            BillAllocation: []
        });
    });

    return {
        company: companyId,
        amount: totalReturnAmount,
        voucherType: "Retail Sales Return",
        isOptional: false,
        voucherNumber: `AGGR-PAY-${date.replace(/-/g, '')}`,
        date: formattedDate,
        partyDetail: partyDetail,
        narration: `Daily Aggregated Sales Returns Payment for ${date}. Total Returns: ${returns.length}`,
        termsAndCondition: ""
    };
}
