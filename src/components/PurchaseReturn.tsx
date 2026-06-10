import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { getToken, rpcApi } from '../lib/api';
import { usePermissions } from '../hooks/usePermissions';
import { PackageX, Plus, Trash2, Save, Loader, AlertCircle, Search, Check, X, Printer, Pencil } from 'lucide-react';
import { calculateGSTBreakdown, GSTTransactionType } from '../utils/gstBreakdown';
import PurchaseReturnInvoicePDF from './PurchaseReturnInvoicePDF';

interface ReturnItem {
  item_id: string; // Batch UUID
  barcode_id: string; // Display barcode
  barcode_8digit: string; // 8-digit alias
  product_id: string; // Product UUID
  design_no: string;
  product_group: string;
  color: string;
  size: string;
  cost: number;
  hsn_code: string;
  condition: string;
  reason: string;
  discount: number;
  gst_rate?: number;
  quantity: number;
  max_quantity: number;
}

export default function PurchaseReturn() {
  const { roleName, permissions } = usePermissions();
  const isVendor = roleName === 'Vendor';
  const [vendors, setVendors] = useState<any[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<any[]>([]);
  const [returns, setReturns] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [showManualSelect, setShowManualSelect] = useState(false);
  const [modalLoading, setModalLoading] = useState(false);
  const [availableItems, setAvailableItems] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [selectedReturnId, setSelectedReturnId] = useState<string | null>(null);
  const [selectedPOData, setSelectedPOData] = useState<any>(null);
  const [editingReturnId, setEditingReturnId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    vendorId: '',
    originalPoId: '',
    returnDate: new Date().toISOString().split('T')[0],
    reason: '',
    notes: '',
    ledgerDiscount: '',
    ledgerFreight: '',
    ledgerFreightGstRate: 5 as 5|18,
  });

  const [barcodeSearch, setBarcodeSearch] = useState('');
  const [returnItems, setReturnItems] = useState<ReturnItem[]>([]);
  const [gstType, setGstType] = useState<GSTTransactionType>('CGST_SGST');
  const [gstAmount, setGstAmount] = useState<string>('0');

  useEffect(() => {
    loadVendors();
    loadReturns();
  }, []);

  useEffect(() => {
    if (formData.vendorId) {
      loadPurchaseOrders(formData.vendorId);
    }
  }, [formData.vendorId]);

  useEffect(() => {
    if (formData.originalPoId) {
      loadSelectedPODetails(formData.originalPoId);
    } else {
      setSelectedPOData(null);
    }
  }, [formData.originalPoId]);

  const loadSelectedPODetails = async (poId: string) => {
    try {
      const { data, error } = await supabase
        .from('purchase_orders')
        .select('*')
        .eq('id', poId)
        .single();
      if (error) throw error;
      setSelectedPOData(data);
      if (data.gst_type) {
        setGstType(data.gst_type as GSTTransactionType);
      } else {
        setGstType('CGST_SGST');
      }

      if (returnItems.length > 0) {
        const taxableValue = Number(data.taxable_value) || 0;
        let gstAmountVal = Number(data.manual_gst_amount) || 0;
        
        if (gstAmountVal === 0 && Number(data.total_amount) > taxableValue) {
          gstAmountVal = Number(data.total_amount) - taxableValue;
        }
        
        const newRate = taxableValue > 0 ? (gstAmountVal / taxableValue) : 0;
        const updatedItems = returnItems.map(item => ({ ...item, gst_rate: newRate }));
        setReturnItems(updatedItems);
        calculateTotalGstForItems(updatedItems);
      }
    } catch (err: any) {
      console.error('Error loading PO details:', err);
    }
  };

  const loadVendors = async () => {
    try {
      const { data, error } = await supabase
        .from('vendors')
        .select('*')
        .eq('active', true)
        .order('name');

      if (error) throw error;
      setVendors(data || []);
    } catch (err: any) {
      console.error('Error loading vendors:', err);
    }
  };

  const loadPurchaseOrders = async (vendorId: string) => {
    try {
      const { data, error } = await supabase
        .from('purchase_orders')
        .select('*')
        .eq('vendor', vendorId)
        .order('order_date', { ascending: false })
        .limit(5000);

      if (error) throw error;
      setPurchaseOrders(data || []);
    } catch (err: any) {
      console.error('Error loading purchase invoices:', err);
    }
  };

  const handleDeleteReturn = async (returnId: string, items: any[], onClose: () => void) => {
    if (!window.confirm('Are you sure you want to DELETE this purchase return? This will PERMANENTLY remove it and reverse inventory changes.')) {
      return;
    }

    setCancelling(true);
    setError('');

    try {
      const { data: returnData, error: returnError } = await supabase
        .from('purchase_returns')
        .select('*')
        .eq('id', returnId)
        .single();

      if (returnError) throw returnError;

      for (const item of items) {
        const { data: batch, error: batchError } = await supabase
          .from('barcode_batches')
          .select('id, available_quantity, total_quantity, status')
          .eq('id', item.item_id)
          .single();

        if (batchError) throw batchError;

        const qtyToReturn = Number(item.quantity) || 1;
        const newTotal = (batch.total_quantity || 0) + qtyToReturn;
        const newAvail = Math.min(newTotal, (batch.available_quantity || 0) + qtyToReturn);

        const { error: updateError } = await supabase
          .from('barcode_batches')
          .update({
            available_quantity: newAvail,
            total_quantity: newTotal,
            status: batch.status === 'returned' ? 'active' : batch.status
          })
          .eq('id', item.item_id);

        if (updateError) throw updateError;

        const { data: userData } = await supabase.auth.getUser();
        const { data: userRecord } = await supabase
          .from('users')
          .select('id')
          .eq('auth_user_id', userData?.user?.id)
          .maybeSingle();

        const { error: defectiveError } = await supabase
          .from('defective_stock')
          .insert([{
            barcode_batch_id: item.item_id,
            barcode_alias: item.barcode_id,
            quantity: qtyToReturn,
            reason: 'Deletion of Purchase Return',
            notes: `Deleted return ${returnData.return_number}`,
            reported_by: userRecord?.id || null,
          }]);

        if (defectiveError) throw defectiveError;
      }

      // Delete items first then the return record
      await supabase.from('purchase_return_items').delete().eq('return_id', returnId);
      const { error: deleteError } = await supabase
        .from('purchase_returns')
        .delete()
        .eq('id', returnId);

      if (deleteError) throw deleteError;

      alert('Purchase return deleted successfully');
      onClose();
      loadReturns();
    } catch (err: any) {
      console.error('Error deleting purchase return:', err);
      setError(err.message || 'Failed to delete purchase return');
    } finally {
      setCancelling(false);
    }
  };

  const loadReturns = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('purchase_returns')
        .select(`
          *,
          vendor:vendors (id, name, vendor_code),
          original_po:purchase_orders (po_number, invoice_number)
        `)
        .order('return_date', { ascending: false });

      if (error) throw error;
      setReturns(data || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleNewReturn = () => {
    setError('');
    setSuccess('');
    setEditingReturnId(null);
    setReturnItems([]);
    setGstAmount('0');
    setFormData({
      vendorId: '',
      originalPoId: '',
      returnDate: new Date().toISOString().split('T')[0],
      reason: '',
      notes: '',
      ledgerDiscount: '',
      ledgerFreight: '',
      ledgerFreightGstRate: 5,
    });
    setGstType('CGST_SGST');
    setShowForm(true);
  };

  const handleEditReturn = async (returnRecord: any) => {
    setError('');
    setSuccess('');
    setLoading(true);
    setEditingReturnId(returnRecord.id);
    
    try {
      // 1. Set form data first
      setFormData({
        vendorId: returnRecord.vendor_id || (typeof returnRecord.vendor === 'object' ? returnRecord.vendor?.id : returnRecord.vendor) || '',
        originalPoId: returnRecord.original_po_id || '',
        returnDate: returnRecord.return_date ? returnRecord.return_date.split('T')[0] : new Date().toISOString().split('T')[0],
        reason: returnRecord.reason || '',
        notes: returnRecord.notes || '',
        ledgerDiscount: returnRecord.ledger_discount != null ? String(returnRecord.ledger_discount) : '',
        ledgerFreight: returnRecord.ledger_freight != null ? String(returnRecord.ledger_freight) : '',
        ledgerFreightGstRate: (returnRecord.ledger_freight_gst_rate === 18 ? 18 : 5) as 5 | 18,
      });

      if (returnRecord.gst_type) {
        setGstType(returnRecord.gst_type as GSTTransactionType);
      }

      // 2. Fetch PO details if originalPoId exists to get base GST rates
      let baseGstRate = 0;
      if (returnRecord.original_po_id) {
        const { data: poData } = await supabase
          .from('purchase_orders')
          .select('*')
          .eq('id', returnRecord.original_po_id)
          .single();
        
        if (poData) {
          setSelectedPOData(poData);
          const taxableValue = Number(poData.taxable_value) || 0;
          let gstAmountVal = Number(poData.manual_gst_amount) || 0;
          if (gstAmountVal === 0 && Number(poData.total_amount) > taxableValue) {
            gstAmountVal = Number(poData.total_amount) - taxableValue;
          }
          baseGstRate = taxableValue > 0 ? (gstAmountVal / taxableValue) : 0;
        }
      }

      // 3. Load return items
      const { data: items, error: itemsErr } = await supabase
        .from('purchase_return_items')
        .select(`
          *,
          item:barcode_batches (
            id, barcode_alias_8digit, design_no, available_quantity, total_quantity, gst_logic, mrp,
            product_group:product_groups (name),
            color:colors (name),
            size:sizes (name)
          )
        `)
        .eq('return_id', returnRecord.id);

      if (itemsErr) throw itemsErr;

      const mappedItems: ReturnItem[] = (items || []).map((ri: any) => {
        const itemGstRate = ri.item ? getGstRateFromBatch(ri.item) : baseGstRate;
        return {
          item_id: ri.item_id,
          barcode_id: ri.barcode_id,
          barcode_8digit: ri.item?.barcode_alias_8digit || ri.barcode_id || '',
          product_id: ri.item?.product_id || '',
          design_no: ri.item?.design_no || '',
          product_group: ri.item?.product_group?.name || '',
          color: ri.item?.color?.name || '',
          size: ri.item?.size?.name || '',
          cost: Number(ri.cost) || 0,
          hsn_code: ri.hsn_code || '',
          condition: ri.condition || 'defective',
          reason: ri.reason || '',
          discount: Number(ri.discount) || 0,
          gst_rate: itemGstRate,
          quantity: Number(ri.quantity) || 1,
          max_quantity: Math.max(
            Number(ri.quantity) || 1,
            (Number(ri.item?.available_quantity) || 0) + (Number(ri.quantity) || 0)
          ),
        };
      });

      setReturnItems(mappedItems);
      calculateTotalGstForItems(mappedItems);
      setShowForm(true);
    } catch (err: any) {
      setError('Failed to load return details: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  // Derive GST rate (as a decimal, e.g. 0.05 or 0.18) from a barcode batch record
  const getGstRateFromBatch = (batch: any): number => {
    const logic = batch?.gst_logic || 'AUTO_5_18';
    const mrp = Number(batch?.mrp) || 0;
    if (logic === 'FLAT_5') return 0.05;
    if (logic === 'AUTO_5_18') return mrp < 2500 ? 0.05 : 0.18;
    if (logic === 'FLAT_18') return 0.18;
    // Fallback: try PO-level GST ratio if selectedPOData is available
    if (selectedPOData) {
      const taxableValue = Number(selectedPOData.taxable_value) || 0;
      let gstAmountVal = Number(selectedPOData.manual_gst_amount) || 0;
      if (gstAmountVal === 0 && Number(selectedPOData.total_amount) > taxableValue) {
        gstAmountVal = Number(selectedPOData.total_amount) - taxableValue;
      }
      return taxableValue > 0 ? gstAmountVal / taxableValue : 0;
    }
    return 0;
  };

  const calculateTotalGstForItems = (items: ReturnItem[]) => {
    const total = items.reduce((sum, item) => {
      const qty = item.quantity || 1;
      const rate = item.gst_rate || 0;
      const perItemCost = item.cost || 0;
      const discountPercent = item.discount || 0;
      const absoluteDiscount = (perItemCost * discountPercent) / 100;
      return sum + (((perItemCost * qty) - (absoluteDiscount * qty)) * rate);
    }, 0);
    setGstAmount(total.toFixed(2));
  };

  const loadAvailableItemsForReturn = async () => {
    if (!formData.vendorId) {
      setError('Please select a vendor first');
      return;
    }

    setModalLoading(true);
    try {
      let query = supabase
        .from('barcode_batches')
        .select(`
          *,
          product_group:product_groups (name),
          color:colors (name),
          size:sizes (name)
        `)
        .eq('vendor', formData.vendorId)
        .in('status', ['Available', 'active'])
        .gt('available_quantity', 0)
        .order('created_at', { ascending: false })
        .limit(500);

      if (formData.originalPoId) {
        query = query.eq('po_id', formData.originalPoId);
      }

      const { data, error } = await query;

      if (error) throw error;
      setAvailableItems(data || []);
    } catch (err: any) {
      console.error('Error loading available items:', err);
      setError('Failed to load available items: ' + err.message);
    } finally {
      setModalLoading(false);
    }
  };

  const addManualItem = (item: any) => {
    const existingIndex = returnItems.findIndex(i => i.barcode_id === item.barcode_alias_8digit);
    if (existingIndex >= 0) {
      const existingItem = returnItems[existingIndex];
      // When editing/adding to an item already in the return list, the true max available
      // is the DB available quantity PLUS what's already reserved in the current return form
      const maxAvailable = (item.available_quantity ?? 0) + (editingReturnId ? existingItem.quantity : 0);
      
      if (maxAvailable <= 0) {
        setError(`Item is out of stock (Available: 0)`);
        setTimeout(() => setError(''), 3000);
        return;
      }

      if (existingItem.quantity >= maxAvailable) {
        setError(`Cannot add more than available stock (${maxAvailable})`);
        setTimeout(() => setError(''), 3000);
        return;
      }
      const updatedItems = [...returnItems];
      updatedItems[existingIndex].quantity += 1;
      setReturnItems(updatedItems);
      calculateTotalGstForItems(updatedItems);
      setShowManualSelect(false);
      setSearchQuery('');
      setSuccess('Item quantity increased');
      setTimeout(() => setSuccess(''), 2000);
      return;
    }

    const gstRate = getGstRateFromBatch(item);
    const newItem: ReturnItem = {
      item_id: item.id,
      barcode_id: item.barcode_alias_8digit,
      barcode_8digit: item.barcode_alias_8digit,
      product_id: item.product_id,
      design_no: item.design_no,
      product_group: item.product_group?.name || '',
      color: item.color?.name || '',
      size: item.size?.name || '',
      cost: Number(item.cost_actual) || 0,
      hsn_code: item.hsn_code || '',
      condition: 'defective',
      reason: '',
      discount: 0,
      gst_rate: gstRate,
      quantity: 1,
      max_quantity: Math.min(Number(item.total_quantity || 0), Number(item.available_quantity) || 0),
    };

    const updatedItems = [...returnItems, newItem];
    setReturnItems(updatedItems);
    calculateTotalGstForItems(updatedItems);

    setShowManualSelect(false);
    setSearchQuery('');
    setSuccess('Item added to return list');
    setTimeout(() => setSuccess(''), 2000);
  };

  const searchItemByBarcode = async () => {
    if (!barcodeSearch.trim()) {
      setError('Please enter a barcode');
      return;
    }

    setError('');
    try {
      const { data, error } = await supabase
        .from('barcode_batches')
        .select(`
          *,
          product_group:product_groups (name),
          color:colors (name),
          size:sizes (name)
        `)
        .eq('barcode_alias_8digit', barcodeSearch.trim())
        .in('status', ['Available', 'active'])
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        setError('Item not found with this barcode');
        return;
      }

      // Use robust string comparison for vendor IDs, handling potential object values
      const itemVendorId = typeof data.vendor === 'object' ? String(data.vendor?.id || '') : String(data.vendor || '');
      const currentVendorId = String(formData.vendorId || '');

      if (currentVendorId && itemVendorId !== currentVendorId) {
        setError('This barcode belongs to a different vendor');
        return;
      }

      if (formData.originalPoId && data.po_id && data.po_id !== formData.originalPoId) {
        setError('This item belongs to a different original invoice');
        return;
      }

      const existingIndex = returnItems.findIndex(item => item.barcode_id === data.barcode_alias_8digit);
      if (existingIndex >= 0) {
        const existingItem = returnItems[existingIndex];
        // When editing/adding to an item already in the return list, the true max available
        // is the DB available quantity PLUS what's already reserved in the current return form
        const maxAvailable = (data.available_quantity ?? 0) + (editingReturnId ? existingItem.quantity : 0);
        
        if (maxAvailable <= 0) {
          setError(`Item is out of stock (Available: 0)`);
          return;
        }

        if (existingItem.quantity >= maxAvailable) {
          setError(`Cannot return more than available stock (${maxAvailable})`);
          return;
        }
        const updatedItems = [...returnItems];
        updatedItems[existingIndex].quantity += 1;
        setReturnItems(updatedItems);
        calculateTotalGstForItems(updatedItems);
        setBarcodeSearch('');
        setSuccess('Item quantity increased');
        setTimeout(() => setSuccess(''), 2000);
        return;
      }

      if ((data.available_quantity ?? 0) <= 0) {
        setError(`Item is out of stock (Available: 0)`);
        return;
      }

      const gstRate = getGstRateFromBatch(data);
      const newItem: ReturnItem = {
        item_id: data.id,
        barcode_id: data.barcode_alias_8digit,
        barcode_8digit: data.barcode_alias_8digit,
        product_id: data.product_id,
        design_no: data.design_no,
        product_group: data.product_group?.name || '',
        color: data.color?.name || '',
        size: data.size?.name || '',
        cost: Number(data.cost_actual) || 0,
        hsn_code: data.hsn_code || '',
        condition: 'defective',
        reason: '',
        discount: 0,
        gst_rate: gstRate,
        quantity: 1,
        max_quantity: Math.min(Number(data.total_quantity || 0), Number(data.available_quantity) || 0),
      };

      let currentPO = selectedPOData;
      if (!currentPO && data.po_id) {
        const { data: po } = await supabase
          .from('purchase_orders')
          .select('*')
          .eq('id', data.po_id)
          .single();
        if (po) {
          currentPO = po;
          setFormData(prev => ({ ...prev, originalPoId: po.id }));
          setGstType(po.gst_type as GSTTransactionType);
          setSelectedPOData(po);
        }
      }

      if (currentPO) {
        const taxableValue = Number(currentPO.taxable_value) || 0;
        let gstAmountVal = Number(currentPO.manual_gst_amount) || 0;

        if (gstAmountVal === 0 && Number(currentPO.total_amount) > taxableValue) {
          gstAmountVal = Number(currentPO.total_amount) - taxableValue;
        }

        newItem.gst_rate = taxableValue > 0 ? (gstAmountVal / taxableValue) : 0;
      }

      const updatedItems = [...returnItems, newItem];
      setReturnItems(updatedItems);
      calculateTotalGstForItems(updatedItems);

      setBarcodeSearch('');
      setSuccess('Item added to return list');
      setTimeout(() => setSuccess(''), 2000);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const removeItem = (index: number) => {
    const updated = returnItems.filter((_, i) => i !== index);
    setReturnItems(updated);
    calculateTotalGstForItems(updated);
  };

  const updateQuantity = (index: number, rawValue: string) => {
    let value = parseInt(rawValue);
    if (isNaN(value) || value < 1) return;
    
    const updated = [...returnItems];
    const item = updated[index];
    if (value > item.max_quantity) {
      setError(`Cannot exceed available stock (${item.max_quantity})`);
      setTimeout(() => setError(''), 3000);
      value = item.max_quantity;
    }
    
    updated[index] = { ...item, quantity: value };
    setReturnItems(updated);
    calculateTotalGstForItems(updated);
  };

  const updateItemField = (index: number, field: keyof ReturnItem, value: any) => {
    const updated = [...returnItems];
    updated[index] = { ...updated[index], [field]: value };
    setReturnItems(updated);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!formData.vendorId || returnItems.length === 0) {
      setError('Please select a vendor and add at least one item');
      return;
    }

    setLoading(true);

    // ---- EDIT PATH ----
    if (editingReturnId) {
      try {
        const itemsCostWithLineDiscounts = returnItems.reduce((sum, item) => {
          const qty = item.quantity || 1;
          const perItemCost = Number(item.cost) || 0;
          const discountPercent = Number(item.discount) || 0;
          const absoluteDiscount = (perItemCost * discountPercent) / 100;
          return sum + ((perItemCost * qty) - (absoluteDiscount * qty));
        }, 0);
        const ledgerDiscountAmt = parseFloat(formData.ledgerDiscount || '0');
        const ledgerFreightAmt = parseFloat(formData.ledgerFreight || '0');
        const taxableValue = Math.max(0, itemsCostWithLineDiscounts - ledgerDiscountAmt);
        const itemsGstAmt = parseFloat(gstAmount || '0');
        const freightGst = ledgerFreightAmt > 0 ? (ledgerFreightAmt * formData.ledgerFreightGstRate) / 100 : 0;
        const totalGstAmount = itemsGstAmt + freightGst;
        const gstBreakdown = calculateGSTBreakdown(totalGstAmount, gstType);
        const grandTotal = Math.round(taxableValue + ledgerFreightAmt + totalGstAmount);

        const payload = {
          return_date: formData.returnDate,
          reason: formData.reason,
          notes: formData.notes,
          ledger_discount: ledgerDiscountAmt > 0 ? ledgerDiscountAmt : null,
          ledger_freight: ledgerFreightAmt > 0 ? ledgerFreightAmt : null,
          ledger_freight_gst_rate: ledgerFreightAmt > 0 ? formData.ledgerFreightGstRate : null,
          gst_type: gstType,
          gst_amount: itemsGstAmt,
          cgst_amount: gstBreakdown.cgstAmount,
          sgst_amount: gstBreakdown.sgstAmount,
          igst_amount: gstBreakdown.igstAmount,
          total_amount: taxableValue,
          total_return_amount: grandTotal,
          items: returnItems.map(item => ({
            item_id: item.item_id, // This is the BarcodeBatch UUID
            barcode_id: item.barcode_8digit || item.item_id, // This is the text alias
            reason: item.reason,
            condition: item.condition,
            cost: item.cost,
            discount: item.discount,
            quantity: item.quantity,
            hsn_code: item.hsn_code,
          })),
        };

        const apiBase = (import.meta.env.VITE_API_URL as string) || 'http://localhost:3000';
        const res = await fetch(`${apiBase}/api/purchase-returns/bulk-update/${editingReturnId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${getToken() || ''}`,
          },
          body: JSON.stringify(payload),
        });

        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(errBody.message || `Server error: ${res.status}`);
        }

        setSuccess('Purchase return updated successfully');
        setEditingReturnId(null);
        setReturnItems([]);
        setShowForm(false);
        setFormData({
          vendorId: '',
          originalPoId: '',
          returnDate: new Date().toISOString().split('T')[0],
          reason: '',
          notes: '',
          ledgerDiscount: '',
          ledgerFreight: '',
          ledgerFreightGstRate: 5,
        });
        loadReturns();
      } catch (err: any) {
        console.error('Error updating purchase return:', err);
        setError(err.message || 'Failed to update purchase return');
      } finally {
        setLoading(false);
      }
      return;
    }

    try {


      // Final availability check before proceeding
      const batchIds = returnItems.map(i => i.item_id);
      const { data: batches, error: batchesError } = await supabase
        .from('barcode_batches')
        .select('id, barcode_alias_8digit, available_quantity')
        .in('id', batchIds);

      if (batchesError) throw batchesError;

      for (const item of returnItems) {
        const batch = batches?.find((b: any) => b.id === item.item_id);
        if (!batch) {
          console.warn(`Batch not found for ID: ${item.item_id}`, batches);
          throw new Error(`Inventory record not found for Item ${item.barcode_id}. Please refresh and try again. (ID: ${item.item_id})`);
        }
        const available = Number(batch.available_quantity) || 0;
        if (item.quantity > available) {
          throw new Error(`Item ${item.barcode_id} (${item.design_no}) is no longer available in inventory. Current Stock: ${available}, Requested: ${item.quantity}`);
        }
      }

      let returnNumber = `RET-${Date.now()}`;
      try {
        const res = await rpcApi.call('generate_purchase_return_number');
        if (res.success && res.data) {
          returnNumber = res.data;
        }
      } catch (rpcErr) {
        console.warn('Failed to generate robust return number, falling back to timestamp:', rpcErr);
      }
      const itemsCostWithLineDiscounts = returnItems.reduce((sum, item) => {
        const qty = item.quantity || 1;
        const perItemCost = Number(item.cost) || 0;
        const discountPercent = Number(item.discount) || 0;
        const absoluteDiscount = (perItemCost * discountPercent) / 100;
        return sum + ((perItemCost * qty) - (absoluteDiscount * qty));
      }, 0);
      const ledgerDiscount = parseFloat(formData.ledgerDiscount || '0');
      
      const ledgerFreight = parseFloat(formData.ledgerFreight || '0');
      const ledgerFreightGstRate = formData.ledgerFreightGstRate;
      
      const taxableValue = Math.max(0, itemsCostWithLineDiscounts - ledgerDiscount);
      
      const itemsGst = parseFloat(gstAmount || '0');
      const freightGst = ledgerFreight > 0 ? (ledgerFreight * ledgerFreightGstRate) / 100 : 0;
      const totalGstAmount = itemsGst + freightGst;

      const gstBreakdown = calculateGSTBreakdown(totalGstAmount, gstType);
      const grandTotal = Math.round(taxableValue + ledgerFreight + totalGstAmount);

      const payload = {
        return_number: returnNumber,
        vendor_id: formData.vendorId,
        original_po_id: formData.originalPoId || null,
        return_date: formData.returnDate,
        total_items: returnItems.reduce((sum, item) => sum + (item.quantity || 1), 0),
        ledger_discount: ledgerDiscount > 0 ? ledgerDiscount : null,
        ledger_freight: ledgerFreight > 0 ? ledgerFreight : null,
        ledger_freight_gst_rate: ledgerFreight > 0 ? ledgerFreightGstRate : null,
        gst_type: gstType,
        gst_amount: itemsGst,
        cgst_amount: gstBreakdown.cgstAmount,
        sgst_amount: gstBreakdown.sgstAmount,
        igst_amount: gstBreakdown.igstAmount,
        total_amount: taxableValue,
        total_return_amount: grandTotal,
        reason: formData.reason,
        notes: formData.notes,
        status: 'sent',
        items: returnItems.map(item => ({
          item_id: item.item_id, // This is the BarcodeBatch UUID
          barcode_id: item.barcode_8digit || item.item_id, // This is the text alias
          reason: item.reason,
          condition: item.condition,
          cost: item.cost,
          discount: item.discount,
          quantity: item.quantity,
          hsn_code: item.hsn_code,
        })),
      };

      const apiBase = (import.meta.env.VITE_API_URL as string) || 'http://localhost:3000';
      const res = await fetch(`${apiBase}/api/purchase-returns/bulk-create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${getToken() || ''}`,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.message || `Server error: ${res.status}`);
      }

      setSuccess(`Purchase return ${returnNumber} created successfully with ${returnItems.length} items`);

      setFormData({
        vendorId: '',
        originalPoId: '',
        returnDate: new Date().toISOString().split('T')[0],
        reason: '',
        notes: '',
        ledgerDiscount: '',
        ledgerFreight: '',
        ledgerFreightGstRate: 5,
      });
      setReturnItems([]);
      setShowForm(false);
      loadReturns();
    } catch (err: any) {
      console.error('Error creating purchase return:', err);
      setError(err.message || 'Failed to create purchase return');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto">
      <div className="bg-white rounded-xl shadow-lg p-8">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center">
            <PackageX className="w-8 h-8 text-red-600 mr-3" />
            <div>
              <h2 className="text-3xl font-bold text-gray-800">Purchase Returns</h2>
              <p className="text-sm text-gray-600 mt-1">Manage returns to vendors with automatic inventory updates</p>
            </div>
          </div>
          {!isVendor && (
            <button
              onClick={() => {
                if (showForm) {
                  setShowForm(false);
                  setEditingReturnId(null);
                  setReturnItems([]);
                } else {
                  handleNewReturn();
                }
              }}
              className="px-6 py-3 bg-red-600 text-white rounded-lg hover:bg-red-700 flex items-center"
            >
              {showForm ? (
                <>
                  <X className="w-5 h-5 mr-2" />
                  Cancel
                </>
              ) : (
                <>
                  <Plus className="w-5 h-5 mr-2" />
                  New Return
                </>
              )}
            </button>
          )}
        </div>

        {error && (
          <div className="mb-4 bg-red-50 text-red-600 p-4 rounded-lg flex items-center">
            <AlertCircle className="w-5 h-5 mr-2" />
            {error}
          </div>
        )}

        {success && (
          <div className="mb-4 bg-green-50 text-green-600 p-4 rounded-lg flex items-center">
            <Check className="w-5 h-5 mr-2" />
            {success}
          </div>
        )}

        {showForm ? (
          <form onSubmit={handleSubmit} className="space-y-6 mb-8">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Vendor <span className="text-red-500">*</span>
                </label>
                <select
                  value={formData.vendorId}
                  onChange={(e) => setFormData({ ...formData, vendorId: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500"
                  required
                >
                  <option value="">Select Vendor</option>
                  {vendors.map((vendor) => (
                    <option key={vendor.id} value={vendor.id}>
                      {vendor.name} ({vendor.vendor_code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Original Purchase Invoice (Optional)
                </label>
                <div className="relative">
                  <div className="flex gap-2 mb-2">
                    <input
                      type="text"
                      placeholder="Search Invoice # or PO #..."
                      value={invoiceSearch}
                      onChange={(e) => setInvoiceSearch(e.target.value)}
                      className="flex-1 px-3 py-1 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-red-500"
                    />
                    {invoiceSearch && (
                      <button
                        type="button"
                        onClick={() => setInvoiceSearch('')}
                        className="p-1 text-gray-400 hover:text-gray-600"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <select
                    value={formData.originalPoId}
                    onChange={(e) => setFormData({ ...formData, originalPoId: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500"
                    disabled={!formData.vendorId}
                  >
                    <option value="">Select Invoice</option>
                    {purchaseOrders
                      .filter(po => {
                        if (!invoiceSearch) return true;
                        const s = invoiceSearch.toLowerCase();
                        return (po.po_number || '').toLowerCase().includes(s) || 
                               (po.invoice_number || '').toLowerCase().includes(s);
                      })
                      .map((po) => (
                        <option key={po.id} value={po.id}>
                          {po.po_number} - {po.invoice_number || 'No Invoice'}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Return Date <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  value={formData.returnDate}
                  onChange={(e) => setFormData({ ...formData, returnDate: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Return Reason
                </label>
                <input
                  type="text"
                  value={formData.reason}
                  onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500"
                  placeholder="e.g., Defective items"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Notes
              </label>
              <textarea
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500"
                rows={2}
                placeholder="Additional notes"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  GST Type <span className="text-red-500">*</span>
                </label>
                {permissions.can_view_cost && (
                  <select
                    value={gstType}
                    onChange={(e) => setGstType(e.target.value as GSTTransactionType)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500"
                  >
                    <option value="CGST_SGST">CGST + SGST</option>
                    <option value="IGST">IGST</option>
                  </select>
                )}
                {!permissions.can_view_cost && (
                  <div className="w-full px-4 py-2 border border-solid border-gray-300 rounded-lg bg-gray-50 text-gray-500">
                    {gstType === 'CGST_SGST' ? 'CGST + SGST' : 'IGST'}
                  </div>
                )}
              </div>

              {permissions.can_view_cost && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    GST Amount
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={gstAmount}
                    onChange={(e) => setGstAmount(e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500"
                    placeholder="Enter GST amount"
                  />
                </div>
              )}
            </div>

            <div className="border-t pt-6">
              <h3 className="text-lg font-bold text-gray-800 mb-4">Return Items</h3>

              <div className="flex gap-2 mb-4">
                <input
                  type="text"
                  value={barcodeSearch}
                  onChange={(e) => setBarcodeSearch(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && (e.preventDefault(), searchItemByBarcode())}
                  className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500"
                  placeholder="Scan or enter barcode"
                />
                <button
                  type="button"
                  onClick={searchItemByBarcode}
                  className="px-6 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 flex items-center"
                >
                  <Search className="w-5 h-5 mr-2" />
                  Scan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    loadAvailableItemsForReturn();
                    setShowManualSelect(true);
                  }}
                  className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center"
                >
                  <Plus className="w-5 h-5 mr-2" />
                  Select Item
                </button>
              </div>

              {returnItems.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-gray-50 border-b">
                      <tr>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Barcode</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Design</th>
                         <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Product</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Color</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Size</th>
                        {permissions.can_view_cost && (
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Cost</th>
                        )}
                        <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase text-blue-600 font-bold">Qty</th>
                        <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase text-green-600 font-bold">Shop Stock</th>
                        <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase text-orange-600 font-bold">Max Return</th>
                        {permissions.can_view_cost && (
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase italic">Disc %</th>
                        )}
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase text-blue-600 font-bold">HSN</th>
                        {permissions.can_view_cost && (
                          <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase text-purple-600 font-bold">GST Rate</th>
                        )}
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Condition</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Reason</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {returnItems.map((item, index) => (
                        <tr key={index}>
                          <td className="px-4 py-3 text-sm">{item.barcode_id}</td>
                          <td className="px-4 py-3 text-sm">{item.design_no}</td>
                          <td className="px-4 py-3 text-sm">{item.product_group}</td>
                           <td className="px-4 py-3 text-sm">{item.color}</td>
                          <td className="px-4 py-3 text-sm">{item.size}</td>
                          {permissions.can_view_cost && (
                            <td className="px-4 py-3 text-sm">₹{Number(item.cost).toFixed(2)}</td>
                          )}
                          <td className="px-4 py-3 text-right">
                            <input
                              type="number"
                              min="1"
                              max={item.max_quantity}
                              value={item.quantity === 0 ? '' : item.quantity}
                              onChange={(e) => updateQuantity(index, e.target.value)}
                              className={`w-16 px-2 py-1 border rounded text-sm text-right font-bold ml-auto ${
                                item.quantity > item.max_quantity ? 'border-red-500 bg-red-50 text-red-600' : 'border-gray-300'
                              }`}
                            />
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-green-600">
                            {Number(item.max_quantity) - (item.quantity || 0)}
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-orange-600">
                            {item.max_quantity}
                          </td>
                          {permissions.can_view_cost && (
                            <td className="px-4 py-3 text-sm">
                              <div className="relative">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="0.01"
                                  value={item.discount === 0 ? '' : item.discount}
                                  onChange={(e) => {
                                    let val = parseFloat(e.target.value) || 0;
                                    if (val > 100) val = 100;
                                    updateItemField(index, 'discount', val);
                                    calculateTotalGstForItems(returnItems.map((it, i) => i === index ? { ...it, discount: val } : it));
                                  }}
                                  className="w-20 pr-6 px-2 py-1 border border-red-300 bg-red-50 rounded text-sm text-right font-medium"
                                  placeholder="0"
                                />
                                <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-red-400">%</span>
                              </div>
                            </td>
                          )}
                          <td className="px-4 py-3 text-sm font-bold text-blue-600">{item.hsn_code || '-'}</td>
                          {permissions.can_view_cost && (
                            <td className="px-4 py-3 text-center">
                              <span className={`px-2 py-1 rounded text-xs font-bold ${
                                (item.gst_rate || 0) > 5 ? 'bg-purple-100 text-purple-700' : 'bg-emerald-100 text-emerald-700'
                              }`}>
                                {item.gst_rate || 0}%
                              </span>
                            </td>
                          )}
                          <td className="px-4 py-3 text-sm">
                            <select
                              value={item.condition}
                              onChange={(e) => updateItemField(index, 'condition', e.target.value)}
                              className="px-2 py-1 border border-gray-300 rounded text-sm"
                            >
                              <option value="defective">Defective</option>
                              <option value="damaged">Damaged</option>
                              <option value="wrong_item">Wrong Item</option>
                              <option value="excess">Excess</option>
                            </select>
                          </td>
                          <td className="px-4 py-3 text-sm">
                            <input
                              type="text"
                              value={item.reason}
                              onChange={(e) => updateItemField(index, 'reason', e.target.value)}
                              className="w-full px-2 py-1 border border-gray-300 rounded text-sm"
                              placeholder="Reason"
                            />
                          </td>
                          <td className="px-4 py-3 text-sm">
                            <button
                              type="button"
                              onClick={() => removeItem(index)}
                              className="text-red-600 hover:text-red-800"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-center py-8 text-gray-500">
                  No items added. Scan or search items by barcode to add them to the return.
                </div>
              )}
            </div>

            {/* Other Ledger Section */}
            {returnItems.length > 0 && (
              <div className="border-t-2 border-gray-200 pt-6 mt-6">
                <h3 className="text-xl font-bold text-gray-800 mb-1">Other Ledger</h3>
                <p className="text-sm text-gray-500 mb-4">
                  Discount reduces the taxable value. Freight is taxed at the selected GST rate and added separately.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Discount */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Ledger Discount (–)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-semibold">₹</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={formData.ledgerDiscount === '0' ? '' : (formData.ledgerDiscount || '')}
                        onChange={(e) => {
                          setFormData({ ...formData, ledgerDiscount: e.target.value });
                        }}
                        className="w-full pl-8 pr-4 py-2 border-2 border-red-200 rounded-lg focus:ring-2 focus:ring-red-400 focus:border-red-400 bg-red-50"
                        placeholder="0.00"
                      />
                    </div>
                    {parseFloat(formData.ledgerDiscount) > 0 && (
                      <p className="text-xs text-red-600 mt-1 font-medium">– ₹{parseFloat(formData.ledgerDiscount).toFixed(2)} deducted from sum of items</p>
                    )}
                  </div>

                  {/* Freight */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Freight / Charges (+)
                    </label>
                    <div className="flex gap-2">
                      {/* GST Rate Dropdown */}
                      <select
                        value={formData.ledgerFreightGstRate}
                        onChange={(e) => {
                          setFormData({ ...formData, ledgerFreightGstRate: parseInt(e.target.value) as 5 | 18 });
                        }}
                        className="w-36 px-3 py-2 border-2 border-blue-200 rounded-lg focus:ring-2 focus:ring-blue-400 bg-blue-50 font-semibold text-blue-800"
                      >
                        <option value={5}>Freight 5%</option>
                        <option value={18}>Freight 18%</option>
                      </select>
                      {/* Amount */}
                      <div className="relative flex-1">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-semibold">₹</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={formData.ledgerFreight === '0' ? '' : (formData.ledgerFreight || '')}
                          onChange={(e) => {
                            setFormData({ ...formData, ledgerFreight: e.target.value });
                          }}
                          className="w-full pl-8 pr-4 py-2 border-2 border-blue-200 rounded-lg focus:ring-2 focus:ring-blue-400 focus:border-blue-400 bg-blue-50"
                          placeholder="0.00"
                        />
                      </div>
                    </div>
                    {parseFloat(formData.ledgerFreight) > 0 && (
                      <p className="text-xs text-blue-700 mt-1 font-medium">
                        ₹{parseFloat(formData.ledgerFreight).toFixed(2)} freight + {formData.ledgerFreightGstRate}% GST
                        = <span className="font-bold">₹{((parseFloat(formData.ledgerFreight) || 0) * formData.ledgerFreightGstRate / 100).toFixed(2)}</span> freight GST
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Totals Section */}
            {permissions.can_view_cost && returnItems.length > 0 && (() => {
              const itemsSubtotal = returnItems.reduce((sum, item) => sum + (Number(item.cost) * (item.quantity || 1)), 0);
              const itemsDiscounts = returnItems.reduce((sum, item) => {
                const perItemCost = Number(item.cost) || 0;
                const discountPercent = Number(item.discount) || 0;
                const absoluteDiscount = (perItemCost * discountPercent) / 100;
                return sum + (absoluteDiscount * (item.quantity || 1));
              }, 0);
              const itemsTotalAfterDisc = itemsSubtotal - itemsDiscounts;
              const ledgerDiscountAmt = parseFloat(formData.ledgerDiscount || '0');
              const ledgerFreightAmt = parseFloat(formData.ledgerFreight || '0');
              const taxableVal = Math.max(0, itemsTotalAfterDisc - ledgerDiscountAmt);
              const itemsGstAmount = parseFloat(gstAmount || '0');
              const freightGstAmount = ledgerFreightAmt > 0 ? (ledgerFreightAmt * formData.ledgerFreightGstRate) / 100 : 0;
              const totalGst = itemsGstAmount + freightGstAmount;
              const grandTotal = Math.round(taxableVal + ledgerFreightAmt + totalGst);

              return (
                <div className="bg-gray-50 p-6 rounded-lg mb-8 border border-gray-200 ml-auto max-w-md mt-6">
                  <div className="flex justify-between text-sm text-gray-600 mb-2">
                    <span>Items Total (after line disc):</span>
                    <span>₹{itemsTotalAfterDisc.toFixed(2)}</span>
                  </div>
                  {ledgerDiscountAmt > 0 && (
                    <div className="flex justify-between text-sm text-red-600 mb-2">
                      <span>Ledger Discount (–):</span>
                      <span>– ₹{ledgerDiscountAmt.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-lg font-bold text-gray-800 border-b border-gray-200 pb-2 mb-2">
                    <span>Total Taxable Value:</span>
                    <span>₹{taxableVal.toFixed(2)}</span>
                  </div>
                  {ledgerFreightAmt > 0 && (
                    <>
                      <div className="flex justify-between text-base font-semibold text-blue-600 mt-2">
                        <span>Freight (+):</span>
                        <span>+ ₹{ledgerFreightAmt.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-sm font-medium text-blue-500 mt-0.5">
                        <span>Freight GST ({formData.ledgerFreightGstRate}%):</span>
                        <span>+ ₹{freightGstAmount.toFixed(2)}</span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between text-lg font-bold text-gray-700 mt-2 border-t border-gray-200 pt-2">
                    <span>Items GST:</span>
                    <span className="text-gray-800">₹{itemsGstAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-xs font-medium text-gray-500 mt-0.5 italic">
                    <span>Total GST: ₹{totalGst.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-2xl font-bold text-gray-800 border-t-2 border-gray-300 mt-3 pt-3">
                    <span>Return Grand Total:</span>
                    <span>₹{grandTotal.toLocaleString('en-IN')}</span>
                  </div>
                </div>
              );
            })()}

            <div className="flex justify-end gap-4">
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setReturnItems([]);
                  setEditingReturnId(null);
                  setFormData({
                    vendorId: '',
                    originalPoId: '',
                    returnDate: new Date().toISOString().split('T')[0],
                    reason: '',
                    notes: '',
                    ledgerDiscount: '',
                    ledgerFreight: '',
                    ledgerFreightGstRate: 5,
                  });
                }}
                className="px-6 py-3 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading || returnItems.length === 0}
                className="px-6 py-3 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:bg-gray-400 flex items-center"
              >
                {loading ? (
                  <>
                    <Loader className="w-5 h-5 mr-2 animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    <Save className="w-5 h-5 mr-2" />
                    {editingReturnId ? 'Update Return' : 'Create Return'}
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Return Number</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Date</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Vendor</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Invoice Number</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Items</th>
                  {permissions.can_view_cost && (
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Amount</th>
                  )}
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Reason</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {returns.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-gray-500">
                      No purchase returns found. Click "New Return" to create one.
                    </td>
                  </tr>
                ) : (
                  returns.map((returnRecord) => (
                    <tr key={returnRecord.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 text-sm font-medium">{returnRecord.return_number}</td>
                      <td className="px-4 py-3 text-sm">
                        {new Date(returnRecord.return_date).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <div>{returnRecord.vendor?.name || 'N/A'}</div>
                        <div className="text-xs text-gray-500">{returnRecord.vendor?.vendor_code}</div>
                      </td>
                      <td className="px-4 py-3 text-sm">
                        {returnRecord.original_po?.po_number || 'N/A'}
                      </td>
                      <td className="px-4 py-3 text-sm">{returnRecord.total_items}</td>
                      {permissions.can_view_cost && (
                        <td className="px-4 py-3 text-sm font-medium">
                          ₹{Number(returnRecord.total_return_amount || returnRecord.total_amount).toFixed(2)}
                        </td>
                      )}
                      <td className="px-4 py-3 text-sm">
                        <span className={`px-2 py-1 rounded-full text-xs font-semibold ${
                          ['completed', 'confirmed', 'sent'].includes(returnRecord.status?.toLowerCase())
                            ? 'bg-green-100 text-green-800'
                            : returnRecord.status?.toLowerCase() === 'cancelled'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-yellow-100 text-yellow-800'
                          }`}>
                          {returnRecord.status?.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm">{returnRecord.reason || '-'}</td>
                      <td className="px-4 py-3 text-sm">
                         <div className="flex gap-2">
                          {!isVendor && (
                            <button
                              onClick={() => handleEditReturn(returnRecord)}
                              className="p-1 text-gray-400 hover:text-blue-600 transition-colors"
                              title="Edit Return"
                            >
                              <Pencil className="w-5 h-5" />
                            </button>
                          )}
                          <button
                            onClick={() => setSelectedReturnId(returnRecord.id)}
                            className="p-1 text-gray-400 hover:text-red-600 transition-colors"
                            title="View/Print Invoice"
                          >
                            <Printer className="w-5 h-5" />
                          </button>
                          {['admin', 'sub-admin'].includes(roleName?.toLowerCase() || '') && (
                            <button
                              onClick={async () => {
                                // We need to fetch the items for this return to delete it from the list
                                const { data: returnItems, error: itemsError } = await supabase
                                  .from('purchase_return_items')
                                  .select('*')
                                  .eq('return_id', returnRecord.id);
                                
                                if (itemsError) {
                                  alert('Error fetching items for deletion: ' + itemsError.message);
                                  return;
                                }
                                
                                handleDeleteReturn(returnRecord.id, returnItems || [], () => {});
                              }}
                              className="p-1 text-gray-400 hover:text-red-600 transition-colors"
                              title="Delete Return"
                            >
                              <X className="w-5 h-5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedReturnId && (
        <PurchaseReturnInvoicePDF
          returnId={selectedReturnId}
          onClose={() => setSelectedReturnId(null)}
          onDelete={handleDeleteReturn}
          cancelling={cancelling}
          error={error}
        />
      )}

      {showManualSelect && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-5xl w-full max-h-[80vh] overflow-hidden flex flex-col">
            <div className="flex items-center justify-between p-6 border-b">
              <h3 className="text-2xl font-bold text-gray-800">Select Item to Return</h3>
              <button
                onClick={() => {
                  setShowManualSelect(false);
                  setSearchQuery('');
                }}
                className="p-2 hover:bg-gray-100 rounded-lg transition"
              >
                <X className="w-6 h-6 text-gray-600" />
              </button>
            </div>

            <div className="p-6">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by barcode, design no, or product name..."
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 mb-4"
                autoFocus
              />
            </div>

            <div className="flex-1 overflow-y-auto px-6 pb-6">
              <table className="w-full">
                <thead className="bg-gray-50 sticky top-0">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">Barcode</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">Design</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">Product</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">Color</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">Size</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">Status</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-700 uppercase">Cost</th>
                    <th className="px-4 py-3 text-center text-xs font-medium text-gray-700 uppercase">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {modalLoading ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-gray-500">
                        <Loader className="w-8 h-8 animate-spin mx-auto mb-2 text-blue-600" />
                        Loading items...
                      </td>
                    </tr>
                  ) : availableItems
                    .filter(item => {
                      if (!searchQuery) return true;
                      const query = searchQuery.toLowerCase();
                      return (
                        (item.barcode_alias_8digit || '').toLowerCase().includes(query) ||
                        (item.design_no || '').toLowerCase().includes(query) ||
                        item.product_group?.name?.toLowerCase().includes(query) ||
                        item.color?.name?.toLowerCase().includes(query) ||
                        item.size?.name?.toLowerCase().includes(query)
                      );
                    })
                    .slice(0, 100)
                    .map((item) => (
                      <tr key={item.id} className="hover:bg-gray-50">
                        <td className="px-4 py-3 text-sm font-mono">{item.barcode_alias_8digit}</td>
                        <td className="px-4 py-3 text-sm">{item.design_no}</td>
                        <td className="px-4 py-3 text-sm">{item.product_group?.name}</td>
                        <td className="px-4 py-3 text-sm">{item.color?.name}</td>
                        <td className="px-4 py-3 text-sm">{item.size?.name}</td>
                        <td className="px-4 py-3 text-sm">
                          <span className={`px-2 py-1 rounded-full text-xs font-semibold ${
                            item.status === 'Available' ? 'bg-green-100 text-green-800' :
                            item.status === 'Sold' ? 'bg-blue-100 text-blue-800' :
                            'bg-gray-100 text-gray-800'
                          }`}>
                            {item.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-right">₹{Number(item.cost_actual || 0).toFixed(2)}</td>
                        <td className="px-4 py-3 text-center">
                          <button
                            onClick={() => addManualItem(item)}
                            disabled={item.status === 'Returned'}
                            className="px-4 py-1 bg-red-600 text-white rounded hover:bg-red-700 text-sm disabled:bg-gray-400 disabled:cursor-not-allowed"
                          >
                            Return
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {availableItems.filter(item => {
                if (!searchQuery) return true;
                const query = searchQuery.toLowerCase();
                return (
                  (item.barcode_alias_8digit || '').toLowerCase().includes(query) ||
                  (item.design_no || '').toLowerCase().includes(query) ||
                  item.product_group?.name?.toLowerCase().includes(query)
                );
              }).length === 0 && (
                <div className="text-center py-12 text-gray-500">
                  <Search className="w-16 h-16 mx-auto mb-4 text-gray-300" />
                  <p>No items found matching your search</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
