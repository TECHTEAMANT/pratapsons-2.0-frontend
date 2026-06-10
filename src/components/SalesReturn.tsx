import { useState, useEffect, useRef, useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { PackageX, Search, X, Plus, FileText, Scan, AlertCircle } from 'lucide-react';
import { api, rpcApi, salesReturnsApi } from '../lib/api';
import { GSTTransactionType } from '../utils/gstBreakdown';
import { scanBarcode } from '../utils/barcodeScanning';
// import SalesReturnInvoicePDF from './SalesReturnInvoicePDF';
import SalesReturnLetterheadPDF from './SalesReturnLetterheadPDF';
// import CreditCouponPDF from './CreditCouponPDF';

interface Invoice {
  id: string;
  invoice_number: string;
  invoice_date: string;
  customer_mobile: string;
  customer_name: string;
  total_mrp: number;
  net_payable: number;
  total_discount: number;
  loyalty_redemption_amount: number;
  voucher_discount: number;
  special_discount: number;
  additional_charges_total: number;
  amount_paid: number;
  amount_pending: number;
  salesman_id: string | null;
  coupon_amount: number;
  payment_details?: any;
  gst_type?: string;
  matchedItem?: {
    design_no: string;
    product_description: string;
    selling_price: number;
    mrp: number;
  };
}

interface InvoiceItem {
  id: string;
  barcode_8digit: string;
  design_no: string;
  product_description: string;
  quantity: number;
  selling_price: number;
  total_value: number;
  hsn_code: string | null;
  mrp: number;
  taxable_value: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  salesman_id: string | null;
  on_approval: boolean;
}

interface SalesReturn {
  id: string;
  return_number: string;
  return_date: string;
  invoice_number: string;
  customer_name: string;
  customer_mobile: string;
  return_reason: string;
  total_return_amount: number;
  credit_note_number: string;
  status: string;
  salesman_id: string | null;
  salesman?: {
    name: string;
    salesman_code: string;
  };
  created_at: string;
}

export default function SalesReturn() {
  const { user } = useAuth();
  const isAdmin = user?.role?.toLowerCase().includes('admin') || user?.permissions?.can_manage_users;

  const [returns, setReturns] = useState<SalesReturn[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [invoiceItems, setInvoiceItems] = useState<InvoiceItem[]>([]);
  const [invoiceRatio, setInvoiceRatio] = useState<number>(1);
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [returnQuantities, setReturnQuantities] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [returnReason, setReturnReason] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [gstType, setGstType] = useState<GSTTransactionType>('CGST_SGST');
  const [showLetterheadModal, setShowLetterheadModal] = useState(false);
  const [selectedReturnId, setSelectedReturnId] = useState<string | null>(null);
  // const [showCouponPrint, setShowCouponPrint] = useState(false);
  // const [generatedCouponNo, setGeneratedCouponNo] = useState<string | null>(null);
  const [listSearchQuery, setListSearchQuery] = useState('');
  const [barcodeSearchQuery, setBarcodeSearchQuery] = useState('');
  const [returnAdditionalCharges, setReturnAdditionalCharges] = useState<number>(0);
  const [additionalChargesGstRate, setAdditionalChargesGstRate] = useState<number>(18);
  const [isEditMode, setIsEditMode] = useState(false);
  const [editingReturnId, setEditingReturnId] = useState<string | null>(null);
  const [isViewOnly, setIsViewOnly] = useState(false);
  const [isAdminOverride, setIsAdminOverride] = useState(false);
  const [previouslyReturnedQuantities, setPreviouslyReturnedQuantities] = useState<Record<string, number>>({});
  const [linkedCoupon, setLinkedCoupon] = useState<{ coupon_no: string; status: string; amount: number } | null>(null);
  const [returnDate, setReturnDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const barcodeInputRef = useRef<HTMLInputElement>(null);

  const filteredReturns = useMemo(() => {
    if (!listSearchQuery.trim()) return returns;
    const query = listSearchQuery.toLowerCase();
    return returns.filter(ret => {
      return (
        ret.return_number.toLowerCase().includes(query) ||
        ret.invoice_number.toLowerCase().includes(query) ||
        ret.customer_name.toLowerCase().includes(query) ||
        ret.customer_mobile.toLowerCase().includes(query) ||
        (ret.credit_note_number && ret.credit_note_number.toLowerCase().includes(query)) ||
        (ret.salesman?.salesman_code && ret.salesman.salesman_code.toLowerCase().includes(query))
      );
    });
  }, [returns, listSearchQuery]);

  const totalItemsValue = useMemo(() => {
    return invoiceItems.reduce((sum, item) => {
      const itemTotal = Number(item.total_value) || (Number(item.selling_price || item.mrp || 0) * Number(item.quantity || 1));
      return sum + itemTotal;
    }, 0);
  }, [invoiceItems]);

  useEffect(() => {
    loadReturns();
  }, []);

  const loadReturns = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('sales_returns')
        .select(`
          *,
          salesman:salesmen(name, salesman_code)
        `)
        .order('created_at', { ascending: false })
        .limit(500);

      if (error) throw error;
      
      // Fetch items separately for each return to ensure reliability
      const returnsWithItems = await Promise.all((data || []).map(async (ret: any) => {
        const { data: items } = await supabase
          .from('sales_return_items')
          .select('*')
          .eq('return_id', ret.id);
        return { ...ret, items: items || [] };
      }));

      setReturns(returnsWithItems);
    } catch (err: any) {
      console.error('Error loading returns:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadPreviousReturns = async (invoiceId: string, invoiceNumber: string, excludeReturnId?: string | null) => {
    try {
      const { data: allRelatedReturns } = await supabase
        .from('sales_returns')
        .select('id')
        .or(`invoice_id.eq.${invoiceId},invoice_number.eq.${invoiceNumber}`);
      
      let relatedReturnIds = (allRelatedReturns || []).map((r: any) => r.id);
      if (excludeReturnId) {
        relatedReturnIds = relatedReturnIds.filter((id: string) => id !== excludeReturnId);
      }
      
      const prevQtyMap: Record<string, number> = {};
      if (relatedReturnIds.length > 0) {
        const { data: prevReturns } = await supabase
          .from('sales_return_items')
          .select('barcode_8digit, design_no, quantity')
          .in('sales_return_id', relatedReturnIds);

        (prevReturns || []).forEach((item: any) => {
          const key = item.barcode_8digit ? String(item.barcode_8digit).trim() : String(item.design_no).trim();
          if (key) {
            prevQtyMap[key] = (prevQtyMap[key] || 0) + Number(item.quantity);
          }
        });
      }
      setPreviouslyReturnedQuantities(prevQtyMap);
      return prevQtyMap;
    } catch (err) {
      console.error('Error loading previous returns:', err);
      return {};
    }
  };

  const handleEdit = async (ret: SalesReturn) => {
    setLoading(true);
    setError('');
    setIsEditMode(true);
    setEditingReturnId(ret.id);
    setIsViewOnly(false);
    setIsAdminOverride(false);
    setReturnDate(ret.return_date ? new Date(ret.return_date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]);
    
    try {
      // 1. Re-fetch return info and items separately for maximum reliability
      const { data: fullRet, error: fullError } = await supabase
        .from('sales_returns')
        .select('*')
        .eq('id', ret.id)
        .single();

      if (fullError) throw fullError;

      const { data: retItems } = await supabase
        .from('sales_return_items')
        .select('*')
        .eq('return_id', ret.id);
      
      fullRet.items = retItems || [];

      // 2. Fetch Invoice
      const { data: invData, error: invError } = await supabase
        .from('sales_invoices')
        .select('*')
        .eq('id', fullRet.invoice_id)
        .single();
      
      if (invError) throw invError;
      setGstType(invData.gst_type === 'IGST' ? 'IGST' : 'CGST_SGST');

      // 3. Coupon status
      if (fullRet.credit_coupon_no) {
        const { data: cData } = await supabase
          .from('credit_coupons')
          .select('coupon_no, status, amount')
          .eq('coupon_no', fullRet.credit_coupon_no)
          .single();
        if (cData) {
          setLinkedCoupon(cData);
          if (cData.status === 'redeemed') {
            if (isAdmin) setIsAdminOverride(true);
            else setIsViewOnly(true);
          }
        }
      }

      // 4. Ground Truth
      const gtRes = await api.get(`/sales/invoices/${invData.id}/ground-truth`);
      if (!gtRes.success || !gtRes.data) throw new Error(gtRes.message || 'Failed to fetch ground truth');
      const truth = gtRes.data;
      
      // 5. Load OTHER returns history
      await loadPreviousReturns(invData.id, invData.invoice_number, ret.id);

      // 6. Setup Modal State
      setInvoiceItems(truth.items || []);
      const trueNetPayable = Number(truth.net_payable);
      const trueTotalMrp = Number(truth.total_mrp);
      
      // Calculate a "True Ratio" based on the ground truth (original net before returns)
      const originalNetPayable = Number(truth.original_net_payable || truth.net_payable);
      let ratio = originalNetPayable / (trueTotalMrp || 1);
      if (ratio > 1) ratio = 1;
      if (ratio < 0) ratio = 0;
      setInvoiceRatio(ratio);

      setSelectedInvoice({
        ...invData,
        total_mrp: trueTotalMrp,
        total_discount: Number(truth.total_discount),
        net_payable: trueNetPayable,
        amount_paid: Number(truth.amount_paid),
        amount_pending: Number(truth.amount_pending)
      });
      
      setReturnReason(fullRet.return_reason || '');
      setReturnAdditionalCharges(Number(fullRet.additional_charges_total_returned || 0));
      setAdditionalChargesGstRate(Number(fullRet.additional_charges_gst_rate || 18));
      
      // 7. Match Items with robust normalization
      const newSelection = new Set<string>();
      const newQuantities: Record<string, number> = {};
      const normalize = (val: any) => String(val || "").trim().toLowerCase();
      
      (fullRet.items || []).forEach((ri: any) => {
        const riBarcode = normalize(ri.barcode_8digit);
        const riDesign = normalize(ri.design_no);
        const riMrp = Number(ri.mrp || 0);

        const originalItem = (truth.items || []).find((ii: any) => {
          const iiBarcode = normalize(ii.barcode_8digit);
          const iiDesign = normalize(ii.design_no);
          const iiMrp = Number(ii.mrp || 0);

          // 1. Try matching by barcode if both have one
          if (riBarcode && iiBarcode && riBarcode === iiBarcode) return true;
          
          // 2. Try matching by design and MRP if no barcode match
          if (riDesign && iiDesign && riDesign === iiDesign) {
            return Math.abs(riMrp - iiMrp) < 1; // Tolerance for rounding
          }
          
          return false;
        });

        if (originalItem) {
          newSelection.add(originalItem.id);
          newQuantities[originalItem.id] = Number(ri.quantity);
        } else {
          console.warn("Could not match return item:", ri);
        }
      });
      
      if (fullRet.items?.length > 0 && newSelection.size === 0) {
        setError("Warning: Could not automatically match previously returned items. Please select them manually before updating.");
      }
      
      setSelectedItems(newSelection);
      setReturnQuantities(newQuantities);
      setShowCreateModal(true);
    } catch (err: any) {
      console.error('Error loading edit data:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const searchInvoices = async () => {
    if (!searchQuery.trim()) {
      setError('Please enter invoice number or customer mobile');
      return;
    }

    setLoading(true);
    setError('');
    try {
      // Build the base query with all necessary fields and joins
      let query = supabase
        .from('sales_invoices')
        .select(`
          *,
          total_mrp,
          total_discount,
          loyalty_redemption_amount,
          voucher_discount,
          special_discount,
          net_payable,
          salesman:salesmen(name, salesman_code)
        `);

      // Apply filtering based on search query type (mobile or invoice no)
      const term = searchQuery.trim();
      if (term.match(/^\d+$/) && term.length >= 4) {
        // If it looks like a mobile number or part of it, search both
        query = query.or(`invoice_number.ilike.%${term}%,customer_mobile.ilike.%${term}%`);
      } else {
        // Otherwise search specifically for invoice number
        query = query.ilike('invoice_number', `%${term}%`);
      }

      // Execute query with sorting and limit
      const { data, error } = await query
        .order('invoice_date', { ascending: false })
        .limit(50);

      if (error) throw error;
      
      setInvoices(data || []);

      if (!data || data.length === 0) {
        setError('No invoices found matching "' + term + '"');
      }
    } catch (err: any) {
      console.error('Error searching invoices:', err);
      setError(err.message || 'Error searching invoices');
    } finally {
      setLoading(false);
    }
  };

  const searchInvoicesByBarcode = async () => {
    if (!barcodeSearchQuery.trim()) {
      setError('Please enter a barcode');
      return;
    }

    setLoading(true);
    setError('');
    try {
      let searchCode = barcodeSearchQuery.trim();

      // Step 0: Resolve barcode using global utility (handles alias vs structured)
      const itemInfo = await scanBarcode(searchCode);
      
      if (itemInfo) {
        searchCode = itemInfo.barcode_8digit;
        setBarcodeSearchQuery(searchCode);
      }

      const { data: itemData, error: itemError } = await supabase
        .from('sales_invoice_items')
        .select('invoice_id, design_no, product_description, selling_price, mrp')
        .eq('barcode_8digit', searchCode);
      
      if (itemError) throw itemError;
      if (!itemData || itemData.length === 0) {
        setError('No sale found for this barcode');
        setInvoices([]);
        return;
      }

      // Create a map of invoice_id to item info using lowercase string keys for robustness
      const itemMap: Record<string, any> = {};
      itemData.forEach((item: any) => {
        if (item.invoice_id) {
          itemMap[item.invoice_id.toString().toLowerCase()] = item;
        }
      });

      const invoiceIds = Object.keys(itemMap);
      const { data, error } = await supabase
        .from('sales_invoices')
        .select(`
          *,
          total_mrp,
          total_discount,
          loyalty_redemption_amount,
          voucher_discount,
          special_discount,
          net_payable,
          salesman:salesmen(name, salesman_code)
        `)
        .in('id', invoiceIds)
        .order('invoice_date', { ascending: false });

      if (error) throw error;
      
      // Defensive: Some local shims might ignore the .in() filter and return all rows.
      // We filter manually on the frontend to be sure we only show requested invoices.
      const invoiceIdSet = new Set(invoiceIds.map(id => id.toString().toLowerCase()));
      
      // Attach matched item info using an extremely robust find-based lookup
      const invoicesWithItems = (data || [])
        .filter((inv: any) => inv.id && invoiceIdSet.has(inv.id.toString().toLowerCase()))
        .map((inv: any) => {
          const invId = String(inv.id || '').toLowerCase();
          const invNum = String(inv.invoice_number || '').toLowerCase();

          const matchingItem = itemData.find((item: any) => {
            const itemInvId = String(item.invoice_id || '').toLowerCase();
            return itemInvId === invId || itemInvId === invNum;
          });

          return {
            ...inv,
            matchedItem: matchingItem || null
          };
        });

      setInvoices(invoicesWithItems);
      if (!invoicesWithItems || invoicesWithItems.length === 0) {
        setError('No associated sale found for this barcode (ID filter mismatch)');
      }
    } catch (err: any) {
      console.error('Error searching invoices by barcode:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadInvoiceItems = async (invoice: Invoice) => {
    setLoading(true);
    try {
      // 1. Fetch Ground Truth from the new backend endpoint
      const response = await api.get(`/sales/invoices/${invoice.id}/ground-truth`);
      
      if (!response.success || !response.data) {
        throw new Error(response.message || 'Failed to fetch ground truth data');
      }

      const truth = response.data;
      
      // 2. Fetch OTHER returns history for this invoice
      const prevQtyMap = await loadPreviousReturns(invoice.id, invoice.invoice_number);

      // 3. Set items and update the invoice with ground-truth values
      setInvoiceItems(truth.items || []);
      
      const trueNetPayable = Number(truth.net_payable);
      const trueAmountPaid = Number(truth.amount_paid);
      const trueAmountPending = Number(truth.amount_pending);

      // Ratio calculation for item-level settlement price
      const originalNetPayable = Number(truth.original_net_payable || truth.net_payable);
      const trueTotalMrp = Number(truth.total_mrp);
      let ratio = originalNetPayable / (trueTotalMrp || 1);
      if (ratio > 1) ratio = 1;
      if (ratio < 0) ratio = 0;
      setInvoiceRatio(ratio);

      setSelectedInvoice({
        ...invoice,
        total_mrp: trueTotalMrp,
        total_discount: Number(truth.total_discount),
        net_payable: trueNetPayable,
        amount_paid: trueAmountPaid,
        amount_pending: trueAmountPending
      });

      // 4. Fetch linked coupon if it exists for the return we might be editing
      setLinkedCoupon(null);
      if (isEditMode && editingReturnId) {
        const { data: retData } = await supabase
          .from('sales_returns')
          .select('credit_coupon_no')
          .eq('id', editingReturnId)
          .single();
        
        if (retData?.credit_coupon_no) {
          const { data: cData } = await supabase
            .from('credit_coupons')
            .select('coupon_no, status, amount')
            .eq('coupon_no', retData.credit_coupon_no)
            .single();
          if (cData) setLinkedCoupon(cData);
        }
      }

      setSelectedItems(new Set());
      setReturnQuantities({});

      // Auto-select matched item if coming from barcode search
      if (invoice.matchedItem && barcodeSearchQuery) {
        const itemToSelect = (truth.items || []).find((i: any) => i.barcode_8digit === barcodeSearchQuery.trim());
        const alreadyReturned = prevQtyMap[itemToSelect?.barcode_8digit || ''] || (itemToSelect?.design_no ? prevQtyMap[itemToSelect.design_no] : 0) || 0;
        const available = (itemToSelect?.quantity || 0) - alreadyReturned;

        if (itemToSelect && available > 0) {
          setSelectedItems(new Set([itemToSelect.id]));
          setReturnQuantities({ [itemToSelect.id]: 1 });
          setBarcodeSearchQuery(''); // Clear search query after match
        } else if (itemToSelect && available <= 0) {
          setError(`Item ${itemToSelect.barcode_8digit} has already been fully returned.`);
        }
      }
    } catch (err: any) {
      console.error('Error loading invoice items:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const toggleItemSelection = (itemId: string) => {
    const newSelection = new Set(selectedItems);
    const newQuantities = { ...returnQuantities };
    if (newSelection.has(itemId)) {
      newSelection.delete(itemId);
      delete newQuantities[itemId];
    } else {
      newSelection.add(itemId);
      newQuantities[itemId] = 1;
    }
    setSelectedItems(newSelection);
    setReturnQuantities(newQuantities);
  };

  const handleQuantityChange = (itemId: string, value: string) => {
    let qty = parseInt(value);
    if (isNaN(qty) || qty < 1) return;
    const item = invoiceItems.find(i => i.id === itemId);
    if (!item) return;

    if (qty > item.quantity) {
      setError(`Cannot return more than purchased (${item.quantity})`);
      setTimeout(() => setError(''), 3000);
      qty = item.quantity;
    }
    
    setReturnQuantities(prev => ({ ...prev, [itemId]: qty }));
  };

  const handleBarcodeScanning = () => {
    if (!barcodeInput.trim()) {
      setError('Please enter a barcode');
      return;
    }

    const foundItem = invoiceItems.find(item => item.barcode_8digit === barcodeInput.trim());

    if (!foundItem) {
      setError(`Item with barcode ${barcodeInput} not found in this invoice`);
      return;
    }

    const newSelection = new Set(selectedItems);
    const newQuantities = { ...returnQuantities };
    
    if (!newSelection.has(foundItem.id)) {
      newSelection.add(foundItem.id);
      newQuantities[foundItem.id] = 1;
      setSelectedItems(newSelection);
      setReturnQuantities(newQuantities);
      setSuccess(`Item ${foundItem.barcode_8digit} added to return`);
      setTimeout(() => setSuccess(''), 2000);
    } else {
      const currentQty = newQuantities[foundItem.id] || 1;
      if (currentQty >= foundItem.quantity) {
        setError(`Cannot return more than purchased (${foundItem.quantity})`);
      } else {
        newQuantities[foundItem.id] = currentQty + 1;
        setReturnQuantities(newQuantities);
        setSuccess(`Item ${foundItem.barcode_8digit} quantity increased`);
        setTimeout(() => setSuccess(''), 2000);
      }
    }

    setBarcodeInput('');
    barcodeInputRef.current?.focus();
  };

  const calculateTotalReturnAmount = () => {
    const total = invoiceItems
      .filter(item => selectedItems.has(item.id))
      .reduce((sum: number, item: InvoiceItem) => {
        // Item settlement logic follows the same rule as the UI display and summary:
        // Prefer exact total_value if available, fallback to ratio only if missing.
        const itemMrp = Number(item.mrp || 0);
        // Use the ground-truth invoice ratio to ensure vouchers/special discounts are applied
        const unitTotalValue = (itemMrp * invoiceRatio);
          
        return sum + (unitTotalValue * (returnQuantities[item.id] || 1));
      }, 0);
    
    // Add additional charges refund
    const finalTotal = total + Number(returnAdditionalCharges || 0);
    return Math.round(finalTotal * 100) / 100;
  };

  const handleSubmit = async () => {
    if (!selectedInvoice) {
      setError('Please select an invoice');
      return;
    }

    if (selectedItems.size === 0) {
      setError('Please select at least one item to return');
      return;
    }

    if (!returnReason.trim()) {
      setError('Please provide a return reason');
      return;
    }

    setLoading(true);
    setError('');

    try {
      let returnNumber = isEditMode && editingReturnId 
        ? (returns.find(r => r.id === editingReturnId)?.return_number || '')
        : `SR${new Date().getFullYear()}${String(Math.floor(Math.random() * 1000000)).padStart(6, '0')}`;
        
      if (!isEditMode) {
        try {
          const res = await rpcApi.call('generate_sales_return_number');
          if (res.success && res.data) returnNumber = res.data;
        } catch (e) {
          console.warn('Failed to generate robust sales return number:', e);
        }
      }

      let creditNoteNumber = undefined;
      if (!isEditMode) {
        try {
          const res = await rpcApi.call('generate_credit_note_number');
          if (res.success && res.data) creditNoteNumber = res.data;
        } catch (e) {
          console.warn('Failed to generate robust credit note number:', e);
        }
      }

      const totalReturnAmount = calculateTotalReturnAmount();
      
      const returnItems = invoiceItems
        .filter(item => selectedItems.has(item.id))
        .map(item => {
          const rtnQty = returnQuantities[item.id] || 1;
          const itemQuantity = Number(item.quantity || 1);
          const itemMrp = Number(item.mrp || 0);
          const itemTotalValue = Number(item.total_value) || (Number(item.selling_price || item.mrp) * itemQuantity);
          
          // Current item settled unit value (pre-header)
          const unitTotalValuePreHeader = itemTotalValue / itemQuantity;
          // After header discounts
          const unitTotalValueSettled = unitTotalValuePreHeader * invoiceRatio;
          
          const rtnTotalValue = unitTotalValueSettled * rtnQty;

          // Taxable value should be prorated from the original item's taxable_value
          const unitTaxableValue = (Number(item.taxable_value) / itemQuantity) * invoiceRatio;
          const rtnTaxableValue = unitTaxableValue * rtnQty;
          const rtnGstAmount = rtnTotalValue - rtnTaxableValue;
          
          // Discount split:
          // Item Level Discount = MRP - TotalValue (per item)
          const itemLevelDiscount = Math.max(0, itemMrp - unitTotalValuePreHeader);
          
          // Header Level Discount = TotalValue (pre-header) - SettledValue (per item)
          const headerLevelDiscountTotal = unitTotalValuePreHeader - unitTotalValueSettled;
          
          // We split the header discount between Loyalty and others based on the invoice ratio composition
          const explicitHeaderDiscounts = Number(selectedInvoice.loyalty_redemption_amount || 0) + 
                                       Number(selectedInvoice.voucher_discount || 0) + 
                                       Number(selectedInvoice.special_discount || 0);
          
          const loyaltyRatio = explicitHeaderDiscounts > 0 ? (Number(selectedInvoice.loyalty_redemption_amount || 0) / explicitHeaderDiscounts) : 0;
          
          const rtnLoyalty = headerLevelDiscountTotal * rtnQty * loyaltyRatio;
          const rtnDiscount = (itemLevelDiscount * rtnQty) + (headerLevelDiscountTotal * rtnQty * (1 - loyaltyRatio));

          return {
            barcode_8digit: item.barcode_8digit,
            design_no: item.design_no,
            product_description: item.product_description,
            hsn_code: item.hsn_code || (gstType === 'CGST_SGST' ? '6404' : '6403'),
            quantity: rtnQty,
            mrp: item.mrp || item.selling_price,
            taxable_value: rtnTaxableValue,
            gst_amount: rtnGstAmount,
            return_amount: rtnTotalValue,
            discount_amount: rtnDiscount,
            loyalty_amount: rtnLoyalty,
            reason: returnReason,
            salesman_id: item.salesman_id,
            on_approval: item.on_approval,
          };
        });

      const salesmanIdFromItems = returnItems.find(i => i.salesman_id)?.salesman_id;

      const returnData = {
        return_number: returnNumber,
        return_date: returnDate,
        invoice_id: selectedInvoice.id,
        invoice_number: selectedInvoice.invoice_number,
        customer_mobile: selectedInvoice.customer_mobile,
        customer_name: selectedInvoice.customer_name,
        return_reason: returnReason,
        total_return_amount: totalReturnAmount,
        total_discount_amount: returnItems.reduce((sum, i) => sum + (i.discount_amount || 0), 0),
        total_loyalty_amount: returnItems.reduce((sum, i) => sum + (i.loyalty_amount || 0), 0),
        gst_type: gstType,
        salesman_id: selectedInvoice.salesman_id || salesmanIdFromItems || null,
        items: returnItems,
        credit_note_number: creditNoteNumber,
        additional_charges_total_returned: Number(returnAdditionalCharges || 0),
        additional_charges_gst_returned: (Number(returnAdditionalCharges || 0) * additionalChargesGstRate) / (100 + additionalChargesGstRate),
        additional_charges_returned: Number(returnAdditionalCharges || 0) - ((Number(returnAdditionalCharges || 0) * additionalChargesGstRate) / (100 + additionalChargesGstRate)),
        additional_charges_gst_rate: additionalChargesGstRate,
      };

      const res = isEditMode && editingReturnId
        ? await salesReturnsApi.update(editingReturnId, returnData)
        : await salesReturnsApi.create(returnData);

      if (!res.success) throw new Error(res.message || 'Failed to process sales return');

      const salesReturn = res.data;

      setSuccess(`Sales Return ${returnNumber} ${isEditMode ? 'updated' : 'created'} successfully!`);
      setShowCreateModal(false);
      setSelectedInvoice(null);
      setInvoiceItems([]);
      setSelectedItems(new Set());
      setReturnQuantities({});
      setReturnReason('');
      setInvoices([]);
      setBarcodeInput('');
      setIsEditMode(false);
      setEditingReturnId(null);
      setIsViewOnly(false);
      setIsAdminOverride(false);
      setPreviouslyReturnedQuantities({});

      setSelectedReturnId(salesReturn.id);
      setShowLetterheadModal(true);

      await loadReturns();

      setTimeout(() => setSuccess(''), 5000);
    } catch (err: any) {
      console.error('Error processing sales return:', err);
      setError(err.message || 'Failed to process sales return');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center">
          <PackageX className="w-8 h-8 text-red-600 mr-3" />
          <div>
            <h2 className="text-3xl font-bold text-gray-800">Sales Returns</h2>
            <p className="text-sm text-gray-600">Process returns and generate credit notes</p>
          </div>
        </div>
        <button
          onClick={() => {
            setIsEditMode(false);
            setEditingReturnId(null);
            setIsViewOnly(false);
            setReturnDate(new Date().toISOString().split('T')[0]);
            setShowCreateModal(true);
          }}
          className="px-6 py-2 bg-gradient-to-r from-red-600 to-orange-600 text-white rounded-lg hover:from-red-700 hover:to-orange-700 flex items-center shadow-md"
        >
          <Plus className="w-5 h-5 mr-2" />
          New Return
        </button>
      </div>

      {error && (
        <div className="bg-gradient-to-r from-red-50 to-red-100 border-2 border-red-300 text-red-700 p-3 rounded-lg mb-4">
          {error}
        </div>
      )}

      {success && (
        <div className="bg-gradient-to-r from-green-50 to-green-100 border-2 border-green-300 text-green-700 p-3 rounded-lg mb-4">
          {success}
        </div>
      )}

      {loading && !showCreateModal && (
        <div className="text-center py-12">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-red-600"></div>
          <p className="mt-4 text-gray-600">Loading returns...</p>
        </div>
      )}

      {!loading && returns.length === 0 && (
        <div className="bg-white rounded-lg shadow-md p-12 text-center">
          <PackageX className="w-16 h-16 mx-auto mb-4 text-gray-300" />
          <p className="text-lg text-gray-600">No sales returns yet</p>
          <p className="text-sm text-gray-500">Click "New Return" to process a return</p>
        </div>
      )}

      {!loading && returns.length > 0 && (
        <div className="bg-white rounded-lg shadow-md overflow-hidden">
          <div className="p-4 bg-gray-50 border-b border-gray-200 flex justify-between items-center">
            <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wider">Processed Returns</h3>
            <div className="relative w-80">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                value={listSearchQuery}
                onChange={(e) => setListSearchQuery(e.target.value)}
                placeholder="Search returns list..."
                className="w-full pl-9 pr-4 py-1.5 text-sm border border-gray-300 rounded-md focus:ring-1 focus:ring-red-500"
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-100">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Return No.</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Date</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Invoice</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Customer</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Items</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Salesman</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Reason</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Amount</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Credit Note</th>
                  <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Status</th>
                  <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredReturns.map((ret) => (
                  <tr key={ret.id} className="hover:bg-red-50">
                    <td className="px-4 py-3 font-semibold text-red-600">{ret.return_number}</td>
                    <td className="px-4 py-3 text-sm">{new Date(ret.return_date).toLocaleDateString()}</td>
                    <td className="px-4 py-3 text-sm font-semibold">{ret.invoice_number}</td>
                    <td className="px-4 py-3 text-sm">
                      {ret.customer_name}
                      <br />
                      <span className="text-xs text-gray-500">{ret.customer_mobile}</span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="max-w-xs">
                        {(ret as any).items?.length > 0 ? (
                          <>
                            {(ret as any).items.slice(0, 3).map((item: any, idx: number) => (
                              <div key={idx} className="mb-1 p-1 bg-gray-50 rounded border border-gray-100 last:mb-0">
                                <div className="font-mono text-gray-500 text-[10px]">{item.barcode_8digit}</div>
                                <div className="font-bold text-red-600 truncate">{item.design_no}</div>
                              </div>
                            ))}
                            {(ret as any).items.length > 3 && (
                              <span className="text-gray-400 italic mt-1 block">+{ (ret as any).items.length - 3 } more items...</span>
                            )}
                          </>
                        ) : (
                          <div className="flex flex-col items-center justify-center p-1 border border-dashed border-red-300 bg-red-50 rounded text-red-600">
                            <AlertCircle className="w-4 h-4 mb-1" />
                            <span className="font-bold text-[10px] uppercase">Fix Required</span>
                            <span className="text-[9px] text-center leading-tight">Click Edit to restore items</span>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm font-semibold text-gray-600">
                      {ret.salesman?.salesman_code || '-'}
                    </td>
                    <td className="px-4 py-3 text-sm max-w-xs truncate">{ret.return_reason}</td>
                    <td className="px-4 py-3 text-right font-bold text-red-600">
                      -₹{Number(ret.total_return_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {ret.credit_note_number ? (
                        <span className="flex items-center text-green-600">
                          <FileText className="w-4 h-4 mr-1" />
                          {ret.credit_note_number}
                        </span>
                      ) : (
                        <span className="text-gray-400">Pending</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`px-2 py-1 rounded text-xs font-semibold ${
                        ret.status === 'completed' ? 'bg-green-100 text-green-800' :
                        ret.status === 'pending' ? 'bg-yellow-100 text-yellow-800' :
                        'bg-red-100 text-red-800'
                      }`}>
                        {ret.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center border">
                      <div className="flex items-center justify-center gap-2">
                        {/* Option: Letterhead Print */}
                        <button
                          onClick={() => {
                            setSelectedReturnId(ret.id);
                            setShowLetterheadModal(true);
                          }}
                          className="p-1.5 text-blue-600 hover:bg-blue-50 rounded transition"
                          title="Print Letterhead Credit Note"
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleEdit(ret)}
                          className="p-1.5 text-orange-600 hover:bg-orange-50 rounded transition"
                          title="Edit Sales Return"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showCreateModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-6xl w-full max-h-[90vh] overflow-hidden flex flex-col">
            <div className="bg-gradient-to-r from-red-600 to-orange-600 p-6 flex items-center justify-between">
              <h3 className="text-2xl font-bold text-white">Create Sales Return</h3>
              <button
                onClick={() => {
                  setShowCreateModal(false);
                  setSelectedInvoice(null);
                  setInvoiceItems([]);
                  setSelectedItems(new Set());
                  setReturnQuantities({});
                  setReturnReason('');
                  setSearchQuery('');
                  setInvoices([]);
                  setBarcodeInput('');
                  // setGeneratedCouponNo(null);
                  // setShowCouponPrint(false);
                  setError('');
                }}
                className="p-2 hover:bg-white/20 rounded-lg transition text-white"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              {error && (
                <div className="bg-red-50 border-l-4 border-red-500 p-4 mb-6">
                  <p className="text-red-700">{error}</p>
                </div>
              )}
              {isViewOnly && (
                <div className="bg-orange-50 border-l-4 border-orange-500 p-4 mb-6">
                  <p className="text-orange-700 font-bold">VIEW ONLY MODE</p>
                  <p className="text-orange-600 text-sm">This return cannot be modified because the associated Credit Coupon has already been redeemed.</p>
                </div>
              )}
              {isAdminOverride && (
                <div className="bg-orange-50 border-l-4 border-orange-500 p-4 mb-6">
                  <p className="text-orange-700 font-bold">ADMIN OVERRIDE ACTIVE</p>
                  <p className="text-orange-600 text-sm">The associated Credit Coupon has already been redeemed, but your administrator privileges allow you to modify this return.</p>
                </div>
              )}
              {success && (
                <div className="bg-green-50 border-l-4 border-green-500 p-4 mb-6">
                  <p className="text-green-700">{success}</p>
                </div>
              )}

              {!selectedInvoice ? (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Search by Invoice or Mobile
                      </label>
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            onKeyPress={(e) => e.key === 'Enter' && searchInvoices()}
                            placeholder="Invoice No. or Mobile..."
                            className="w-full pl-10 pr-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500"
                          />
                        </div>
                        <button
                          onClick={searchInvoices}
                          disabled={loading}
                          className="px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition shadow-sm disabled:opacity-50"
                        >
                          {loading ? '...' : 'Search'}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Search by Item Barcode
                      </label>
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <Scan className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
                          <input
                            type="text"
                            value={barcodeSearchQuery}
                            onChange={(e) => setBarcodeSearchQuery(e.target.value)}
                            onKeyPress={(e) => e.key === 'Enter' && searchInvoicesByBarcode()}
                            placeholder="Scan or enter item barcode..."
                            className="w-full pl-10 pr-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500"
                          />
                        </div>
                        <button
                          onClick={searchInvoicesByBarcode}
                          disabled={loading}
                          className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition shadow-sm disabled:opacity-50"
                        >
                          {loading ? '...' : 'Find Invoice'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {invoices.length > 0 && (
                    <div className="border-2 border-gray-200 rounded-lg max-h-96 overflow-y-auto">
                      <table className="w-full">
                        <thead className="bg-gray-100 sticky top-0">
                          <tr>
                            <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Invoice</th>
                            <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Date</th>
                            <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Customer</th>
                            <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Matched Item</th>
                            <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Amount</th>
                            <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-200">
                          {invoices.map((invoice) => (
                            <tr key={invoice.id} className="hover:bg-red-50">
                              <td className="px-4 py-3 font-semibold">{invoice.invoice_number}</td>
                              <td className="px-4 py-3 text-sm">{new Date(invoice.invoice_date).toLocaleDateString()}</td>
                              <td className="px-4 py-3 text-sm">
                                {invoice.customer_name}
                                <br />
                                <span className="text-xs text-gray-500">{invoice.customer_mobile}</span>
                              </td>
                              <td className="px-4 py-3 text-sm">
                                {invoice.matchedItem ? (
                                  <div className="flex flex-col">
                                    <span className="font-bold text-red-600">{invoice.matchedItem.design_no}</span>
                                    <span className="text-xs text-gray-500 truncate max-w-[200px]">{invoice.matchedItem.product_description}</span>
                                    <span className="text-xs font-semibold">Price: ₹{Number(invoice.matchedItem.selling_price || invoice.matchedItem.mrp).toFixed(2)}</span>
                                  </div>
                                ) : (
                                  <span className="text-gray-400">-</span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right">₹{Number(invoice.net_payable || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                              <td className="px-4 py-3 text-center">
                                <button
                                  onClick={() => loadInvoiceItems(invoice)}
                                  className="px-4 py-1 bg-red-600 text-white rounded hover:bg-red-700 text-sm"
                                >
                                  Select
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="bg-red-50 border-2 border-red-200 rounded-lg p-4 mb-6">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-sm text-red-600">Invoice Number</p>
                        <p className="text-lg font-bold text-red-800">{selectedInvoice.invoice_number}</p>
                      </div>
                      <div>
                        <p className="text-sm text-red-600">Customer</p>
                        <p className="text-lg font-bold text-red-800">{selectedInvoice.customer_name}</p>
                      </div>
                      <div className="col-span-2 mt-2 pt-2 border-t border-red-200 grid grid-cols-2 lg:grid-cols-4 gap-4">
                        <div>
                          <p className="text-[10px] uppercase font-bold text-gray-500">Gross MRP</p>
                          <p className="text-sm font-bold text-gray-800">₹{(Number(selectedInvoice.total_mrp) || totalItemsValue).toLocaleString('en-IN')}</p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase font-bold text-red-500">Items Disc</p>
                          <p className="text-sm font-bold text-red-600">₹{Number(selectedInvoice.total_discount || 0).toLocaleString('en-IN')}</p>
                        </div>
                        <div className="pt-2 border-t border-red-100 col-span-2 lg:col-span-4 grid grid-cols-3 gap-4">
                          <div>
                            <p className="text-[10px] text-green-600 font-bold uppercase tracking-tight">Net Payable</p>
                            <p className="text-lg font-black text-green-700">
                              ₹{Number(selectedInvoice.net_payable).toLocaleString('en-IN')}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-blue-600 font-bold uppercase tracking-tight">Amount Paid</p>
                            <p className="text-lg font-black text-blue-700">
                              ₹{Number(selectedInvoice.amount_paid).toLocaleString('en-IN')}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-red-600 font-bold uppercase tracking-tight">Balance Due</p>
                            <p className="text-lg font-black text-red-700">
                              ₹{Number(selectedInvoice.amount_pending).toLocaleString('en-IN')}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setSelectedInvoice(null);
                        setInvoiceItems([]);
                        setSelectedItems(new Set());
                        setReturnQuantities({});
                        setBarcodeInput('');
                        setLinkedCoupon(null);
                      }}
                      className="mt-4 text-sm text-red-600 hover:text-red-800 underline"
                    >
                      Change Invoice
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Return Date <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="date"
                        value={returnDate}
                        onChange={(e) => setReturnDate(e.target.value)}
                        disabled={isViewOnly}
                        className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 disabled:bg-gray-100"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        GST Type <span className="text-red-500">*</span>
                      </label>
                      <select
                        value={gstType}
                        onChange={(e) => setGstType(e.target.value as GSTTransactionType)}
                        disabled={isViewOnly}
                        className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 disabled:bg-gray-100"
                      >
                        <option value="CGST_SGST">CGST + SGST</option>
                        <option value="IGST">IGST</option>
                      </select>
                    </div>
                  </div>

                  <div className="mb-6">
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Return Reason <span className="text-red-500">*</span>
                    </label>
                    <textarea
                      value={returnReason}
                      onChange={(e) => setReturnReason(e.target.value)}
                      disabled={isViewOnly}
                      rows={3}
                      placeholder="Enter reason for return..."
                      className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 disabled:bg-gray-100"
                    />
                  </div>

                  {selectedInvoice && Number((selectedInvoice as any).additional_charges_total) > 0 && (
                    <div className="bg-emerald-50 border-2 border-emerald-200 rounded-lg p-4 mb-6">
                      <h4 className="text-emerald-800 font-bold mb-3 flex items-center gap-2">
                        <Plus className="w-4 h-4" />
                        Refund Additional Charges (Original: ₹{Number((selectedInvoice as any).additional_charges_total).toFixed(2)})
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                        <div>
                          <label className="block text-xs font-bold text-emerald-700 uppercase mb-1">Refund Amount (Total)</label>
                          <input
                            type="number"
                            max={Number((selectedInvoice as any).additional_charges_total)}
                            value={returnAdditionalCharges || ''}
                            onChange={(e) => setReturnAdditionalCharges(Number(e.target.value))}
                            className="w-full px-4 py-2 border-2 border-emerald-300 rounded-lg focus:ring-2 focus:ring-emerald-500 font-bold text-emerald-800"
                            placeholder="0.00"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-emerald-700 uppercase mb-1">GST Rate of Charges</label>
                          <select
                            value={additionalChargesGstRate}
                            onChange={(e) => setAdditionalChargesGstRate(Number(e.target.value))}
                            disabled={isViewOnly}
                            className="w-full px-4 py-2 border-2 border-emerald-300 rounded-lg focus:ring-2 focus:ring-emerald-500 bg-white disabled:bg-gray-100"
                          >
                            <option value="18">18%</option>
                            <option value="12">12%</option>
                            <option value="5">5%</option>
                            <option value="0">0%</option>
                          </select>
                        </div>
                      </div>
                      <p className="text-[10px] text-emerald-600 mt-2 italic font-medium">
                        * These are service charges (tailoring/delivery). Only refund if applicable.
                      </p>
                    </div>
                  )}

                  {linkedCoupon && (
                    <div className={`border-2 rounded-lg p-4 mb-6 ${
                      linkedCoupon.status === 'redeemed' ? 'bg-gray-50 border-gray-300' : 'bg-blue-50 border-blue-200'
                    }`}>
                      <h4 className={`font-bold mb-1 flex items-center gap-2 ${
                        linkedCoupon.status === 'redeemed' ? 'text-gray-700' : 'text-blue-800'
                      }`}>
                        <FileText className="w-4 h-4" />
                        Linked Credit Coupon
                      </h4>
                      <div className="flex justify-between items-center">
                        <div>
                          <p className="text-sm font-semibold">{linkedCoupon.coupon_no}</p>
                          <p className="text-xs text-gray-500 italic">Created for this return</p>
                        </div>
                        <div className="text-right">
                          <p className={`text-sm font-bold ${
                            linkedCoupon.status === 'redeemed' ? 'text-gray-600' : 'text-blue-700'
                          }`}>
                            ₹{linkedCoupon.amount.toLocaleString('en-IN')}
                          </p>
                          <span className={`text-[10px] uppercase px-2 py-0.5 rounded-full font-bold ${
                            linkedCoupon.status === 'redeemed' ? 'bg-gray-200 text-gray-700' : 'bg-blue-200 text-blue-800'
                          }`}>
                            {linkedCoupon.status}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="mb-6">
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Quick Barcode Scan
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Scan className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
                        <input
                          ref={barcodeInputRef}
                          type="text"
                          value={barcodeInput}
                          onChange={(e) => setBarcodeInput(e.target.value)}
                          onKeyPress={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleBarcodeScanning();
                            }
                          }}
                          placeholder="Scan or enter 8-digit barcode..."
                          className="w-full pl-10 pr-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500"
                        />
                      </div>
                      <button
                        onClick={handleBarcodeScanning}
                        className="px-6 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 flex items-center"
                      >
                        <Plus className="w-5 h-5 mr-1" />
                        Add
                      </button>
                    </div>
                    <p className="text-xs text-gray-500 mt-1">Press Enter after scanning or click Add button</p>
                  </div>

                  <div className="mb-4">
                    <h4 className="text-lg font-semibold text-gray-800 mb-2">Select Items to Return</h4>
                    <p className="text-sm text-gray-600 mb-4">Click on items to select them for return or scan barcode above</p>
                  </div>

                  <div className="border-2 border-gray-200 rounded-lg max-h-96 overflow-y-auto mb-6">
                    <table className="w-full">
                      <thead className="bg-gray-100 sticky top-0">
                        <tr>
                          <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Select</th>
                          <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Barcode</th>
                          <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Design</th>
                          <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Description</th>
                           <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Unit Price</th>
                           <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase text-red-600">Prev. Ret.</th>
                           <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase text-emerald-600">Net Avail.</th>
                           <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Settled Price</th>
                           <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Return Qty</th>
                           <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200">
                        {invoiceItems
                          .filter(item => (item.barcode_8digit && String(item.barcode_8digit).trim() !== "") || (item.design_no && String(item.design_no).trim() !== "")) // Robust filter
                          .map((item) => {
                          const isSelected = selectedItems.has(item.id);
                          const rtnQty = returnQuantities[item.id] || 1;
                          
                          // Shared calculation logic
                          const itemQuantity = Number(item.quantity || 1);
                          const itemMrp = Number(item.mrp || 0);
                          
                          // Use the ground-truth invoice ratio to ensure vouchers/special discounts are applied
                          // even if they weren't distributed to individual line items.
                          
                          // Settled Price: The actual price the customer was charged (after vouchers/discounts)
                          const settledPrice = (itemMrp * invoiceRatio);
                          
                          
                          // Display amounts
                          const displayAmount = settledPrice * rtnQty;

                          const bcKey = String(item.barcode_8digit || '').trim();
                          const dsKey = String(item.design_no || '').trim();
                          const alreadyReturned = (bcKey ? previouslyReturnedQuantities[bcKey] : 0) || (dsKey ? previouslyReturnedQuantities[dsKey] : 0) || 0;
                          
                          const availableToReturn = Math.max(0, itemQuantity - alreadyReturned);
                          const isFullyReturned = availableToReturn <= 0;
                          
                          return (
                          <tr
                            key={item.id}
                            className={`transition ${
                              isFullyReturned ? 'bg-gray-100 opacity-60' :
                              isSelected ? 'bg-red-100' : 'hover:bg-gray-50'
                            }`}
                          >
                            <td className="px-4 py-3 text-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                disabled={isViewOnly || isFullyReturned}
                                onChange={() => toggleItemSelection(item.id)}
                                className={`w-5 h-5 text-red-600 ${isFullyReturned ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                              />
                            </td>
                            <td className="px-4 py-3 font-semibold">{item.barcode_8digit}</td>
                            <td className="px-4 py-3">{item.design_no}</td>
                            <td className="px-4 py-3 text-sm">
                              <div className="flex flex-col">
                                <span>{item.product_description}</span>
                                <div className="flex items-center gap-2 mt-1">
                                  <span className="text-[10px] text-gray-500 font-semibold px-1.5 py-0.5 bg-gray-100 rounded">Purchased: {item.quantity}</span>
                                  {alreadyReturned > 0 && (
                                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-tighter border ${
                                      isFullyReturned ? 'bg-red-50 text-red-700 border-red-200' : 'bg-orange-50 text-orange-700 border-orange-200'
                                    }`}>
                                      {isFullyReturned ? 'Fully Returned' : `Previously Returned: ${alreadyReturned}`}
                                    </span>
                                  )}
                                  {item.on_approval && (
                                    <span className="text-[10px] text-blue-700 font-bold px-1.5 py-0.5 bg-blue-100 border border-blue-200 rounded-full uppercase tracking-tighter">On Approval (Unpaid)</span>
                                  )}
                                </div>
                              </div>
                            </td>
                             <td className="px-4 py-3 text-right">
                               ₹{itemMrp.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                             </td>
                             <td className={`px-4 py-3 text-right font-bold ${alreadyReturned > 0 ? 'text-red-600 bg-red-50' : 'text-gray-400'}`}>
                               {alreadyReturned > 0 ? alreadyReturned : '-'}
                             </td>
                             <td className="px-4 py-3 text-right font-bold text-emerald-600 bg-emerald-50">
                               {availableToReturn}
                             </td>
                             <td className="px-4 py-3 text-right font-bold text-gray-700">
                               ₹{settledPrice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                             </td>
                            <td className="px-4 py-3 text-right">
                              {isSelected ? (
                                <input
                                  type="number"
                                  min="1"
                                  max={availableToReturn}
                                  value={rtnQty}
                                  disabled={isViewOnly}
                                  onChange={(e) => handleQuantityChange(item.id, e.target.value)}
                                  className="w-16 px-2 py-1 text-sm text-right font-bold ml-auto border rounded border-red-300 focus:ring focus:ring-red-200 focus:outline-none disabled:bg-gray-100"
                                />
                              ) : (
                                <span className="text-gray-400">-</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right font-bold">
                              ₹{Number(isSelected ? displayAmount : 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                          </tr>
                        )})}
                      </tbody>
                    </table>
                  </div>

                  <div className="bg-gray-100 p-4 rounded-lg">
                    <div className="flex justify-between items-start">
                      <div className="flex gap-8">
                        <div>
                          <p className="text-sm text-gray-600">Items Selected</p>
                          <p className="text-2xl font-bold text-gray-800">
                            {Array.from(selectedItems).reduce((sum, id) => sum + (returnQuantities[id] || 1), 0)}
                          </p>
                        </div>
                        {selectedInvoice && (
                          <>
                            <div>
                              <p className="text-sm text-orange-600">Loyalty Returned</p>
                              <p className="text-2xl font-bold text-orange-700">
                                ₹{(Array.from(selectedItems).reduce((sum, id) => {
                                  const item = invoiceItems.find(i => i.id === id);
                                  if (!item) return sum;
                                  const qty = returnQuantities[id] || 1;
                                  const itemMrp = Number(item.mrp || 0);
                                  const effectiveSubtotal = Number(selectedInvoice.total_mrp) || totalItemsValue || 1;
                                  const unitLoyalty = (itemMrp / effectiveSubtotal) * Number(selectedInvoice.loyalty_redemption_amount || 0);
                                  return sum + (unitLoyalty * qty);
                                }, 0)).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                              </p>
                            </div>
                            <div>
                              <p className="text-sm text-red-600">Discount Returned</p>
                              <p className="text-2xl font-bold text-red-700">
                                ₹{(Array.from(selectedItems).reduce((sum, id) => {
                                  const item = invoiceItems.find(i => i.id === id);
                                  if (!item) return sum;
                                  const qty = returnQuantities[id] || 1;
                                  
                                  const itemQuantity = Number(item.quantity || 1);
                                  const itemMrp = Number(item.mrp || 0);
                                  const unitSettledPrice = item.total_value 
                                    ? (Number(item.total_value) / itemQuantity)
                                    : (Number(item.selling_price || item.mrp || 0) * invoiceRatio);
                                  
                                  const effectiveSubtotal = Number(selectedInvoice.total_mrp) || totalItemsValue || 1;
                                  const unitLoyalty = (itemMrp / effectiveSubtotal) * Number(selectedInvoice.loyalty_redemption_amount || 0);
                                  const unitTotalDiscount = Math.max(0, itemMrp - unitSettledPrice - unitLoyalty);
                                  
                                  return sum + (unitTotalDiscount * qty);
                                }, 0)).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                              </p>
                            </div>
                          </>
                        )}
                      </div>
                      <div className="text-right flex flex-col items-end gap-1">
                        <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider">Financial Impact</p>
                        <div className="flex flex-col items-end">
                           <div className="flex justify-between w-64 border-b pb-1">
                             <span className="text-sm text-gray-600">Total Return Value:</span>
                             <span className="text-sm font-bold">₹{calculateTotalReturnAmount().toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                           </div>
                          <div className="flex justify-between w-64 pt-1">
                            <p className="text-sm text-red-600 font-bold">Refundable Amount (Coupon):</p>
                            <p className="text-xl font-black text-red-700">
                              ₹{(() => {
                                if (!selectedInvoice) return 0;
                                const totalReturnAmt = calculateTotalReturnAmount();
                                
                                // Simplified Logic: 
                                // 1. The return value first offsets any pending amount on the invoice.
                                // 2. Anything remaining from the return value after clearing the debt is the refund.
                                const currentPending = Math.max(0, Number((selectedInvoice as any).amount_pending || 0));
                                const currentPaid = Math.max(0, Number((selectedInvoice as any).amount_paid || 0));
                                
                                const amountUsedToOffsetPending = Math.min(currentPending, totalReturnAmt);
                                let refund = Math.max(0, totalReturnAmt - amountUsedToOffsetPending);
                                
                                // Safety Cap: Cannot refund more than what the customer has actually paid
                                refund = Math.min(refund, currentPaid);
                                
                                return refund.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                              })()}
                            </p>
                          </div>
                          <p className="text-[10px] text-gray-400 italic font-medium mt-1">
                            * Refund is only generated for paid amounts. Unpaid (Approval) returns offset balance.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 flex justify-end gap-4">
                    <button
                      onClick={() => {
                        setShowCreateModal(false);
                        setSelectedInvoice(null);
                        setInvoiceItems([]);
                        setSelectedItems(new Set());
                        setReturnQuantities({});
                        setReturnReason('');
                        setSearchQuery('');
                        setInvoices([]);
                        setError('');
                      }}
                      className="px-6 py-2 border-2 border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleSubmit}
                      disabled={loading || selectedItems.size === 0 || !returnReason.trim() || isViewOnly}
                      className="px-6 py-2 bg-gradient-to-r from-red-600 to-orange-600 text-white rounded-lg hover:from-red-700 hover:to-orange-700 disabled:from-gray-400 disabled:to-gray-500 flex items-center"
                    >
                      {loading ? (
                        'Processing...'
                      ) : (
                        <>
                          <PackageX className="w-5 h-5 mr-2" />
                          {isEditMode ? 'Update Return' : 'Process Return'}
                        </>
                      )}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* {showPrintModal && selectedReturnId && (
        <SalesReturnInvoicePDF
          returnId={selectedReturnId}
          onClose={() => {
            setShowPrintModal(false);
            setSelectedReturnId(null);
          }}
        />
      )} */}

      {showLetterheadModal && selectedReturnId && (
        <SalesReturnLetterheadPDF
          returnId={selectedReturnId}
          onClose={() => {
            setShowLetterheadModal(false);
            setSelectedReturnId(null);
          }}
        />
      )}

      {/* Commented out as per request
      {showCouponPrint && generatedCouponNo && (
        <CreditCouponPDF
          couponNo={generatedCouponNo}
          onClose={() => {
            setShowCouponPrint(false);
            setGeneratedCouponNo(null);
          }}
        />
      )}
      */}
    </div>
  );
}
