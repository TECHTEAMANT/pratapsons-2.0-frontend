import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { getToken } from '../lib/api';
import { FileText, Plus, Trash2, Save, Upload, Printer, Edit2, Eye, X, Pencil } from 'lucide-react';
import CameraModal from './CameraModal';
import { useCamera } from '../hooks/useCamera';
import { usePermissions } from '../hooks/usePermissions';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import SearchableSelect from './ui/searchable-select';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from './ui/card';
import { GSTType } from '../utils/gst';
import { GSTTransactionType } from '../utils/gstBreakdown';
import { encodeCostForVendor } from '../utils/costEncoding';
import { generateBarcodeDataURL } from '../utils/barcodeGenerator';
import VendorAddModal from './VendorAddModal';

interface SizeQuantity {
  size: string;
  quantity: number;
  print_quantity?: number;
}

interface PurchaseItem {
  id?: string;
  design_no: string;
  product_group: string;
  floor_id?: string;
  color: string;
  sizes: SizeQuantity[];
  cost_per_item: number;
  mrp_markup_percent: number;
  mrp: number;
  gst_logic: GSTType;
  image_url: string;
  description: string;
  order_number: string;
  barcodes_per_item: number;
  payout_code?: string;
  hsn_code: string;
}

interface BarcodePreview {
  barcode_8digit: string;
  barcode_structured: string;
  design_no: string;
  product_group: string;
  color: string;
  size: string;
  quantity: number;
  print_quantity?: number;
  cost: number;
  mrp: number;
  order_number: string;
  payout_code: string;
  hsn_code: string;
}

const safeDateFormat = (val: any) => {
  if (!val) return '';
  try {
    const s = String(val);
    if (s.includes('T')) return s.split('T')[0];
    // If it's already YYYY-MM-DD or similar
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.substring(0, 10);
    return s;
  } catch (e) {
    return '';
  }
};

export default function PurchaseInvoice() {
  const { roleName, permissions } = usePermissions();
  const isVendor = roleName === 'Vendor';
  const [vendors, setVendors] = useState<any[]>([]);
  const [productGroups, setProductGroups] = useState<any[]>([]);
  const [colors, setColors] = useState<any[]>([]);
  const [sizes, setSizes] = useState<any[]>([]);
  const [floors, setFloors] = useState<any[]>([]);
  const [existingDesigns, setExistingDesigns] = useState<any[]>([]);
  const camera = useCamera();

  const [selectedVendor, setSelectedVendor] = useState('');
  const [orderDate, setOrderDate] = useState(new Date().toISOString().split('T')[0]);
  const [vendorInvoiceNumber, setVendorInvoiceNumber] = useState('');
  const [vendorInvoiceDate, setVendorInvoiceDate] = useState(new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<PurchaseItem[]>([]);
  const lastAutoFilledHsn = useRef<string>('');
  const itemFormRef = useRef<HTMLDivElement>(null);

  const [taxableValue, setTaxableValue] = useState('');
  const [calculatedGST, setCalculatedGST] = useState(0);
  const [manualGST, setManualGST] = useState('');
  const [isManualGSTOverridden, setIsManualGSTOverridden] = useState(false);
  const [gstType, setGstType] = useState<GSTTransactionType>('CGST_SGST');

  // Other Ledger
  const [ledgerDiscount, setLedgerDiscount] = useState('');
  const [ledgerFreight, setLedgerFreight] = useState('');
  const [ledgerFreightGstRate, setLedgerFreightGstRate] = useState<5 | 18>(5);

  const [invoiceAttachment, setInvoiceAttachment] = useState('');
  const [invoiceFileName, setInvoiceFileName] = useState('');
  const [uploadingInvoice, setUploadingInvoice] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [savedPOId, setSavedPOId] = useState<string | null>(null);

  const [poNumberInput, setPoNumberInput] = useState('');
  const [poLoading, setPoLoading] = useState(false);
  const [vendorPOs, setVendorPOs] = useState<any[]>([]);
  const [selectedPOId, setSelectedPOId] = useState<string | null>(null);

  const [showItemForm, setShowItemForm] = useState(false);
  const [itemMode, setItemMode] = useState<'new' | 'existing'>('existing');
  const [selectedDesignId, setSelectedDesignId] = useState('');
  const [editingIndex, setEditingIndex] = useState<number | null>(null);

  const [showBarcodePreview, setShowBarcodePreview] = useState(false);
  const [barcodePreviewList, setBarcodePreviewList] = useState<BarcodePreview[]>([]);
  const [showVendorModal, setShowVendorModal] = useState(false);

  // List View State
  const [invoices, setInvoices] = useState<any[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
  const [originalInvoiceQuantities, setOriginalInvoiceQuantities] = useState<Record<string, number>>({});
  const [selectedInvoice, setSelectedInvoice] = useState<any>(null);
  const [selectedInvoiceItems, setSelectedInvoiceItems] = useState<any[]>([]);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [invoicePage, setInvoicePage] = useState(1);
  const [invoiceTotal, setInvoiceTotal] = useState(0);
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [invoicesPerPage, setInvoicesPerPage] = useState(20);
  const INVOICE_PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

  const resetForm = () => {
    setSelectedVendor('');
    setOrderDate(new Date().toISOString().split('T')[0]);
    setVendorInvoiceNumber('');
    setVendorInvoiceDate(new Date().toISOString().split('T')[0]);
    setNotes('');
    setItems([]);
    setTaxableValue('');
    setCalculatedGST(0);
    setLedgerDiscount('');
    setLedgerFreight('');
    setInvoiceAttachment('');
    setSelectedPOId(null);
    setInvoiceFileName('');
    setManualGST('');
    setEditingInvoiceId(null);
    setSavedPOId(null);
    setOriginalInvoiceQuantities({});
    setPoNumberInput('');
    setError('');
    setSuccess('');
    setIsManualGSTOverridden(false);
  };

  const handlePrintBarcodes = () => {
    const poId = savedPOId || selectedInvoice?.id;
    if (poId) {
      try {
        sessionStorage.setItem('returnTo', '#purchase-invoice');
      } catch {}
      const printUrl = `${window.location.origin}${window.location.pathname}#barcode-print?po_id=${poId}&auto=1`;
      window.location.assign(printUrl);
    }
  };

  useEffect(() => {
    loadInvoices(1, '');
  }, []);

  const loadInvoices = async (page = invoicePage, search = invoiceSearch, limit = invoicesPerPage) => {
    setLoadingInvoices(true);
    try {
      const params: Record<string, string> = {
        search_po_number: 'PI',
        sort: 'created_at',
        order: 'desc',
        limit: String(limit),
        page: String(page),
      };
      if (search) params['search'] = search;

      const qs = new URLSearchParams(params).toString();
      const res = await fetch(`${(import.meta.env.VITE_API_URL as string) || 'http://localhost:3000'}/api/purchases/orders?${qs}`, {
        headers: { 'Authorization': `Bearer ${getToken() || ''}` }
      });
      const json = await res.json();
      setInvoices(json.data || []);
      setInvoiceTotal(json.pagination?.total || 0);
    } catch (err) {
      console.error('Error loading invoices:', err);
    } finally {
      setLoadingInvoices(false);
    }
  };

  const fetchInvoiceItems = async (poId: string) => {
    try {
      const apiBase = (import.meta.env.VITE_API_URL as string) || 'http://localhost:3000';
      const res = await fetch(`${apiBase}/api/purchases/bulk-items/${poId}`, {
        headers: {
          'Authorization': `Bearer ${getToken() || ''}`,
        },
      });

      if (!res.ok) throw new Error(`Failed to fetch items: ${res.status}`);
      const result = await res.json();
      const data = result.data || result || [];

      return data.map((row: any) => {
        const pg = typeof row.product_group === 'object' ? row.product_group : { name: '-' };
        const cl = typeof row.color === 'object' ? row.color : { name: '-' };
        const sz = typeof row.size === 'object' ? row.size : { name: '-' };
        
        return {
          ...row,
          quantity: Number(row.quantity) || 0,
          cost_per_item: Number(row.cost_per_item) || 0,
          mrp: Number(row.mrp) || 0,
          mrp_markup_percent: Number(row.mrp_markup_percent) || 0,
          product_group: pg,
          color: cl,
          size: sz
        };
      });
    } catch (err) {
      console.error('Error fetching invoice items:', err);
      return [];
    }
  };

  const handlePreview = async (invoice: any) => {
    setSelectedInvoice(invoice);
    const items = await fetchInvoiceItems(invoice.id);
    setSelectedInvoiceItems(items);
    setIsPreviewOpen(true);
  };

  const handleEditInvoice = async (invoice: any) => {
    setError('');
    setSuccess('');
    resetForm(); // Reset first to clear previous state
    setShowForm(true);
    setIsPreviewOpen(false);
    camera.closeCamera();
    setEditingInvoiceId(invoice.id || null);
    setSavedPOId(null);

    const vendorId = typeof invoice.vendor === 'object' ? invoice.vendor?.id : invoice.vendor;
    if (vendorId) setSelectedVendor(vendorId);
    else setSelectedVendor('');

    setOrderDate(safeDateFormat(invoice.order_date) || new Date().toISOString().split('T')[0]);
    setVendorInvoiceDate(safeDateFormat(invoice.vendor_invoice_date) || safeDateFormat(invoice.order_date) || new Date().toISOString().split('T')[0]);
    if (invoice.invoice_number) setVendorInvoiceNumber(invoice.invoice_number);
    else setVendorInvoiceNumber('');
    if (invoice.notes) setNotes(invoice.notes);
    else setNotes('');

    if (invoice.taxable_value != null) {
      const taxable = typeof invoice.taxable_value === 'number' ? invoice.taxable_value : parseFloat(String(invoice.taxable_value)) || 0;
      setTaxableValue(taxable > 0 ? taxable.toFixed(2) : '');
    } else {
      setTaxableValue('');
    }

    if (invoice.gst_type) setGstType(invoice.gst_type as GSTTransactionType);
    setLedgerDiscount(invoice.ledger_discount != null ? String(invoice.ledger_discount) : '');
    setLedgerFreight(invoice.ledger_freight != null ? String(invoice.ledger_freight) : '');
    setLedgerFreightGstRate((invoice.ledger_freight_gst_rate === 18 ? 18 : 5) as 5 | 18);
    setIsManualGSTOverridden(invoice.manual_gst_amount != null);
    setInvoiceAttachment(invoice.vendor_invoice_attachment || '');
    setManualGST(invoice.manual_gst_amount != null ? String(invoice.manual_gst_amount) : '');

    try {
      console.log('Fetching items for PO:', invoice.id);
      const resItems = await fetch(`${(import.meta.env.VITE_API_URL as string) || 'http://localhost:3000'}/api/purchases/bulk-items/${invoice.id}`, {
        headers: {
          'Authorization': `Bearer ${getToken() || ''}`
        }
      });
      
      if (!resItems.ok) throw new Error(`Status ${resItems.status}`);
      const rawRes = await resItems.json();
      const dbItems = rawRes.data || rawRes || [];

      if (!dbItems || dbItems.length === 0) {
        setItems([]);
        setOriginalInvoiceQuantities({});
        return;
      }

      const quantities: Record<string, number> = {};
      const grouped: Record<string, PurchaseItem> = {};

      dbItems.forEach((row: any) => {
        // Group Key must be consistent to coalesce sizes
        const groupKey = [
          row.design_no || '',
          row.product_group?.id || row.product_group || '',
          row.color?.id || row.color || '',
          row.cost_per_item || 0,
          row.mrp || 0,
          row.mrp_markup_percent || 0,
          row.gst_logic || '',
          row.description || '',
          row.order_number || '',
          row.hsn_code || '',
          row.image_url || '',
          row.barcodes_per_item || 1,
          row.payout_code || '',
          row.floor_id || '',
        ].join('__');

        let existing = grouped[groupKey];
        if (!existing) {
          existing = {
            design_no: row.design_no,
            product_group: row.product_group?.id || row.product_group || '',
            floor_id: row.floor_id || '',
            color: row.color?.id || row.color || '',
            sizes: [],
            cost_per_item: Number(row.cost_per_item) || 0,
            mrp_markup_percent: Number(row.mrp_markup_percent) || 0,
            mrp: Number(row.mrp) || 0,
            gst_logic: row.gst_logic || '18%',
            barcodes_per_item: Number(row.barcodes_per_item) || 1,
            image_url: row.image_url || '',
            description: row.description || row.master_description || '',
            order_number: row.order_number || '',
            hsn_code: row.hsn_code || '',
            payout_code: row.payout_code || '',
          };
          grouped[groupKey] = existing;
        }

        existing.sizes.push({
          size: row.size?.id || row.size || '',
          quantity: Number(row.quantity) || 0,
          print_quantity: (Number(row.quantity) || 0) * (Number(row.barcodes_per_item) || 1),
        });

        if (vendorId) {
          const qtyKey = `${vendorId}__${row.design_no}__${row.product_group?.id || row.product_group}__${row.color?.id || row.color}__${row.size?.id || row.size}`;
          quantities[qtyKey] = (quantities[qtyKey] || 0) + (row.quantity || 0);
        }
      });

      setItems(Object.values(grouped));
      setOriginalInvoiceQuantities(quantities);
    } catch (err: any) {
      console.error('Edit load error:', err);
      setError('Failed to load invoice items');
    }
  };


  const [currentItem, setCurrentItem] = useState<any>({
    design_no: '',
    product_group: '',
    floor_id: '',
    color: '',
    barcodes_per_item: 1,
    sizes: [],
    cost_per_item: '',
    mrp_markup_percent: '',
    mrp: '',
    gst_logic: 'AUTO_5_18',
    image_url: '',
    description: '',
    order_number: '',
    hsn_code: '',
  });

  const [newItemSizes, setNewItemSizes] = useState<SizeQuantity[]>([]);
  const [, setUploadingImage] = useState(false);
  // Camera — always opens webcam via shared hook; cameraTarget controls where photo goes
  const [cameraTarget, setCameraTarget] = useState<'item' | 'invoice'>('item');


  useEffect(() => {
    loadMasterData();
  }, []);

  useEffect(() => {
    setSelectedDesignId('');
    if (selectedVendor) {
      loadExistingDesigns();
      loadVendorPOs();
    } else {
      setVendorPOs([]);
    }
  }, [selectedVendor]);

  useEffect(() => {
    if (sizes.length > 0) {
      setNewItemSizes(sizes.map(s => ({ 
        size: s.id, 
        quantity: 0, 
        print_quantity: 0 
      })));
    }
  }, [sizes]);

  useEffect(() => {
    // When barcodes_per_item or product_group changes, update print_quantity for all sizes
    const barcodesPerItem = parseInt(currentItem.barcodes_per_item) || 1;
    setNewItemSizes(prev => prev.map(s => ({
      ...s,
      print_quantity: s.quantity * barcodesPerItem
    })));
  }, [currentItem.barcodes_per_item, currentItem.product_group]);

  const getTotalQuantity = (item: PurchaseItem | Partial<PurchaseItem>): number => {
    return (item.sizes || []).reduce((sum, sq) => sum + sq.quantity, 0);
  };

  const calculateTotal = (): number => {
    return items.reduce((sum, item) => {
      const qty = getTotalQuantity(item);
      const rawItemTotal = item.cost_per_item * qty;
      // Align with Tally Sync which rounds per item to 2 decimal places
      return sum + parseFloat(rawItemTotal.toFixed(2));
    }, 0);
  };

  useEffect(() => {
    const total = calculateTotal();
    const discount = parseFloat(ledgerDiscount) || 0;
    // Taxable value = items total minus discount only. Freight is taxed separately.
    const adjusted = total - discount;
    const totalStr = adjusted > 0 ? adjusted.toFixed(2) : (total > 0 ? '0.00' : '');
    setTaxableValue(totalStr);
  }, [items, ledgerDiscount]);

  useEffect(() => {
    const freightAmt = parseFloat(ledgerFreight) || 0;
    const freightGst = freightAmt > 0 ? (freightAmt * ledgerFreightGstRate) / 100 : 0;
    let totalGst = freightGst;
    if (taxableValue && parseFloat(taxableValue) > 0) {
      const itemsGst = calculateGSTFromTaxable(parseFloat(taxableValue));
      totalGst = itemsGst + freightGst;
    }
    setCalculatedGST(totalGst);
    if (!isManualGSTOverridden) {
      setManualGST(totalGst.toFixed(2));
    }
  }, [taxableValue, items.length, ledgerFreight, ledgerFreightGstRate, isManualGSTOverridden]);

  const handleItemFieldChange = (field: string, value: any) => {
    setCurrentItem((prev: any) => {
      const updated = { ...prev, [field]: value };
      
      // Calculate MRP or Markup depending on what changed
      if (field === 'product_group' && value) {
        const group = productGroups.find(g => g.id === value);
        if (group) {
          const skipAutoFill = updated.hsn_code && updated.hsn_code !== lastAutoFilledHsn.current;
          if (!skipAutoFill) {
            updated.hsn_code = group.hsn_code || '';
            lastAutoFilledHsn.current = group.hsn_code || '';
          }
          updated.floor_id = group.floor_id || updated.floor_id;
          
          // Auto-select GST logic based on product group name
          const groupNameRaw = (group.name || '').toLowerCase().trim();
          if (groupNameRaw.includes('saree') || groupNameRaw.includes('suit pc') || groupNameRaw.includes('suit piece')) {
            updated.gst_logic = 'FLAT_5';
          } else {
            updated.gst_logic = 'AUTO_5_18'; // Default back to auto if other grouping
          }
        }
      }

      if (field === 'cost_per_item' || field === 'mrp_markup_percent' || field === 'gst_logic') {
        const cost = parseFloat(updated.cost_per_item) || 0;
        const markup = parseFloat(updated.mrp_markup_percent) || 0;
        
        if (cost) {
          const basePrice = cost * (1 + markup / 100);
          let gstMultiplier = 1.05;
          if (updated.gst_logic === 'AUTO_5_18') {
            const estimatedMRP = basePrice * 1.05;
            gstMultiplier = estimatedMRP < 2500 ? 1.05 : 1.18;
          }
          updated.mrp = parseFloat((basePrice * gstMultiplier).toFixed(2));
        }
      } else if (field === 'mrp') {
        const cost = parseFloat(updated.cost_per_item) || 0;
        const mrp = parseFloat(updated.mrp) || 0;
        
        if (cost && mrp) {
          let gstMultiplier = 1.05;
          if (updated.gst_logic === 'AUTO_5_18') {
            // MRP is GST-inclusive. Use 5% if MRP < 2500, else 18%
            gstMultiplier = mrp < 2500 ? 1.05 : 1.18;
          } else if (updated.gst_logic === 'FLAT_5') {
            gstMultiplier = 1.05;
          }
          
          const basePrice = mrp / gstMultiplier;
          const markup = ((basePrice / cost) - 1) * 100;
          updated.mrp_markup_percent = parseFloat(markup.toFixed(2));
        }
      } else if (field === 'barcodes_per_item') {
        const multiplier = parseInt(value) || 1;
        setNewItemSizes(prevSizes => prevSizes.map(s => ({
          ...s,
          print_quantity: s.quantity * multiplier
        })));
      }
      
      return updated;
    });
  };

  const loadMasterData = async () => {
    try {
      const [vendorsRes, groupsRes, colorsRes, sizesRes, floorsRes] = await Promise.all([
        supabase.from('vendors').select('*').eq('active', true),
        supabase.from('product_groups').select('*, floors:floor_id(id, name, floor_code)'),
        supabase.from('colors').select('*'),
        supabase.from('sizes').select('*').order('sort_order'),
        supabase.from('floors').select('*').eq('active', true),
      ]);

      setVendors(vendorsRes.data || []);
      setProductGroups(groupsRes.data || []);
      setColors(colorsRes.data || []);
      setSizes(sizesRes.data || []);
      setFloors(floorsRes.data || []);
    } catch (err) {
      console.error('Error loading master data:', err);
    }
  };

  const loadExistingDesigns = async () => {
    if (!selectedVendor || typeof selectedVendor !== 'string') {
      setExistingDesigns([]);
      return;
    }

    try {
      setError('');
      // Attempt primary fetch with all columns
      const { data, error } = await supabase
        .from('product_masters')
        .select(`
          id,
          design_no,
          product_group:product_groups(id, name, group_code),
          color:colors(id, name, color_code),
          vendor:vendors(id, name, vendor_code),
          gst_logic,
          photos,
          description,
          mrp,
          floor,
          barcodes_per_item,
          payout_code,
          hsn_code
        `)
        .eq('vendor', selectedVendor)
        .limit(10000);

      if (error) {
        console.warn('Primary fetch failed, attempting fallback:', error.message);
        // Fallback: try without payout_code or other potentially missing columns
        const { data: fallbackData, error: fallbackError } = await supabase
          .from('product_masters')
          .select(`
            id,
            design_no,
            product_group:product_groups(id, name, group_code),
            color:colors(id, name, color_code),
            vendor:vendors(id, name, vendor_code),
            gst_logic,
            photos,
            description,
            mrp,
            hsn_code
          `)
          .eq('vendor', selectedVendor)
          .limit(10000);
        
        if (fallbackError) throw fallbackError;
        
        setExistingDesigns((fallbackData || []).map((row: any) => ({
          ...row,
          name: `${row.design_no} - ${row.product_group?.name || ''} - ${row.color?.name || 'No Color'}`,
          floor: row.floor || null,
          barcodes_per_item: row.barcodes_per_item || 1,
          payout_code: '',
          photos: row.photos || [],
        })));
        return;
      }

      setExistingDesigns((data || []).map((row: any) => ({
        id: row.id,
        name: `${row.design_no} - ${row.product_group?.name || ''} - ${row.color?.name || 'No Color'}`,
        design_no: row.design_no,
        product_group: row.product_group,
        color: row.color,
        vendor: row.vendor,
        gst_logic: row.gst_logic,
        photos: row.photos || [],
        description: row.description || '',
        mrp: row.mrp,
        floor: row.floor,
        barcodes_per_item: row.barcodes_per_item || 1,
        payout_code: row.payout_code || '',
        hsn_code: row.hsn_code || '',
      })));
    } catch (err: any) {
      console.error('Error loading existing designs:', err);
      setError('Could not load designs for this vendor. ' + (err.message || ''));
    }
  };

  const loadVendorPOs = async () => {
    if (!selectedVendor || typeof selectedVendor !== 'string') {
      setVendorPOs([]);
      return;
    }

    try {
      const { data } = await supabase
        .from('purchase_orders')
        .select('id, po_number, order_date, status, total_items, total_amount')
        .eq('vendor', selectedVendor)
        .neq('status', 'Cancelled')
        .neq('status', 'Completed')
        .order('order_date', { ascending: false });

      setVendorPOs(data || []);
    } catch (err) {
      console.error('Error loading vendor purchase orders:', err);
    }
  };

  const calculateGSTFromTaxable = (taxableAmount: number): number => {
    // taxableAmount = items_total - discount
    // Proportion each item's share of the raw items total onto the discounted taxable amount
    const rawItemsTotal = calculateTotal();
    if (rawItemsTotal <= 0 || taxableAmount <= 0) return 0;
    let totalGST = 0;
    items.forEach(item => {
      const itemTotal = item.cost_per_item * getTotalQuantity(item);
      // Align with Tally Sync which rounds per item to 2 decimal places before tax calculation
      const rawItemTotal = parseFloat(itemTotal.toFixed(2));
      // Each item contributes proportionally to the discounted taxable amount
      const itemTaxable = (rawItemTotal / rawItemsTotal) * taxableAmount;

      if (item.gst_logic === 'AUTO_5_18') {
        const gstRate = item.mrp < 2500 ? 5 : 18;
        totalGST += (itemTaxable * gstRate) / 100;
      } else if (item.gst_logic === 'FLAT_5') {
        totalGST += (itemTaxable * 5) / 100;
      }
    });
    return totalGST;
  };


  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('Please select an image file');
      return;
    }

    setUploadingImage(true);
    try {
      const reader = new FileReader();
      reader.onloadend = () => {
        setCurrentItem({ ...currentItem, image_url: reader.result as string });
        setUploadingImage(false);
      };
      reader.readAsDataURL(file);
    } catch (err) {
      setError('Failed to upload image');
      setUploadingImage(false);
    }
  };

  const openCamera = (target: 'item' | 'invoice' = 'item') => {
    setCameraTarget(target);
    camera.openCamera();
  };

  const closeCamera = () => camera.closeCamera();

  const capturePhoto = () => {
    camera.capturePhoto((dataUrl) => {
      if (cameraTarget === 'item') {
        setCurrentItem((prev: any) => ({ ...prev, image_url: dataUrl }));
      } else {
        setInvoiceAttachment(dataUrl);
        setInvoiceFileName('Capture_' + new Date().getTime() + '.jpg');
      }
    });
  };

  const clearImage = () => {
    setCurrentItem((prev: any) => ({ ...prev, image_url: '' }));
  };

  if (!showForm) {
    return (
      <div className="max-w-7xl mx-auto">
        <div className="bg-white rounded-xl shadow-lg p-8">
          <div className="flex items-center justify-between mb-8">
            <div className="flex items-center">
              <FileText className="w-8 h-8 text-emerald-600 mr-3" />
              <h2 className="text-3xl font-bold text-gray-800">Purchase Invoices</h2>
            </div>
            {!isVendor && (
              <Button
                onClick={() => {
                  resetForm();
                  setShowForm(true);
                }}
                className="px-6 py-3 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 flex items-center shadow-lg"
              >
                <Plus className="w-5 h-5 mr-2" />
                New Invoice
              </Button>
            )}
          </div>

          {/* Search bar */}
          <div className="mb-4 relative">
            <input
              type="text"
              value={invoiceSearch}
              onChange={(e) => {
                const val = e.target.value;
                setInvoiceSearch(val);
                setInvoicePage(1);
                loadInvoices(1, val);
              }}
              placeholder="Search by invoice #, vendor name or vendor invoice number..."
              className="w-full pl-10 pr-4 py-2 border-2 border-gray-200 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
            />
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-gray-100">
                  <th className="p-4 text-left text-sm font-semibold text-gray-700">Invoice #</th>
                  <th className="p-4 text-left text-sm font-semibold text-gray-700">Vendor</th>
                  <th className="p-4 text-left text-sm font-semibold text-gray-700">Record Date</th>
                  <th className="p-4 text-left text-sm font-semibold text-gray-700">Inv Date</th>
                  <th className="p-4 text-left text-sm font-semibold text-gray-700">Vendor Inv #</th>
                  <th className="p-4 text-left text-sm font-semibold text-gray-700">Total Items</th>
                  {permissions.can_view_cost && (
                    <th className="p-4 text-left text-sm font-semibold text-gray-700">Amount</th>
                  )}
                  <th className="p-4 text-left text-sm font-semibold text-gray-700">Status</th>
                  <th className="p-4 text-left text-sm font-semibold text-gray-700">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loadingInvoices ? (
                   <tr><td colSpan={8} className="p-8 text-center text-gray-500">Loading invoices...</td></tr>
                ) : invoices.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-gray-500">
                      No invoices found. Click "New Invoice" to create one.
                    </td>
                  </tr>
                ) : (
                  <>
                    {invoices.map((inv) => (
                      <tr key={inv.id} className="border-b hover:bg-gray-50">
                        <td className="p-4 text-sm font-semibold text-emerald-600">{inv.po_number}</td>
                        <td className="p-4 text-sm text-gray-700">
                          {inv.vendor?.name}
                          <div className="text-xs text-gray-500">{inv.vendor?.vendor_code}</div>
                        </td>
                        <td className="p-4 text-sm text-gray-700">{new Date(inv.order_date).toLocaleDateString()}</td>
                        <td className="p-4 text-sm text-gray-700">
                          {new Date(inv.vendor_invoice_date || inv.order_date).toLocaleDateString()}
                        </td>
                        <td className="p-4 text-sm text-gray-700">{inv.invoice_number}</td>
                        <td className="p-4 text-sm text-gray-700">{inv.total_items}</td>
                        {permissions.can_view_cost && (
                          <td className="p-4 text-sm font-semibold text-gray-700">₹{Math.round(Number(inv.total_amount || 0)).toLocaleString('en-IN')}</td>
                        )}
                        <td className="p-4">
                          <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                            inv.status === 'Completed' ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'
                          }`}>
                            {inv.status}
                          </span>
                        </td>
                        <td className="p-4">
                          <div className="flex space-x-2">
                            {!isVendor && (
                              <button
                                onClick={() => handleEditInvoice(inv)}
                                className="p-1 text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50 rounded"
                                title="Edit Invoice"
                              >
                                <Pencil className="w-5 h-5" />
                              </button>
                            )}
                            <button
                              onClick={() => handlePreview(inv)}
                              className="p-1 text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded"
                              title="Preview"
                            >
                              <Eye className="w-5 h-5" />
                            </button>
                            {(roleName?.toLowerCase() === 'admin' || roleName?.toLowerCase() === 'sub-admin') && (
                              <button
                                onClick={async () => {
                                  if (!window.confirm('Are you sure you want to delete this invoice? This will REVERT stock levels.')) return;
                                  try {
                                    setLoadingInvoices(true);
                                    // 1. Fetch items to revert stock
                                    const { data: invItems, error: itemsErr } = await supabase
                                      .from('purchase_items')
                                      .select('*')
                                      .eq('po_id', inv.id);
                                    
                                    if (itemsErr) throw itemsErr;

                                    // 2. Revert inventory
                                    for (const item of (invItems || [])) {
                                      const qty = Number(item.quantity) || 0;
                                      const { data: batch } = await supabase
                                        .from('barcode_batches')
                                        .select('available_quantity, total_quantity')
                                        .eq('id', item.barcode_batch_id)
                                        .single();
                                      
                                      if (batch) {
                                        await supabase
                                          .from('barcode_batches')
                                          .update({
                                            available_quantity: Math.max(0, batch.available_quantity - qty),
                                            total_quantity: Math.max(0, batch.total_quantity - qty)
                                          })
                                          .eq('id', item.barcode_batch_id);
                                      }
                                    }

                                    // 3. Delete records
                                    await supabase.from('purchase_items').delete().eq('po_id', inv.id);
                                    await supabase.from('purchase_invoices').delete().eq('id', inv.id);
                                    await supabase.from('purchase_orders').delete().eq('id', inv.id);

                                    setSuccess('Invoice deleted and stock reverted successfully.');
                                    loadInvoices();
                                  } catch (err: any) {
                                    console.error('Delete error:', err);
                                    alert('Error deleting invoice: ' + err.message);
                                  } finally {
                                    setLoadingInvoices(false);
                                  }
                                }}
                                className="p-1 text-red-600 hover:text-red-800 hover:bg-red-50 rounded"
                                title="Delete Invoice"
                              >
                                <Trash2 className="w-5 h-5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {/* Server-side pagination row */}
                    {invoiceTotal > 0 && (
                      <tr>
                        <td colSpan={8} className="p-4 border-t">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div className="flex items-center gap-3 text-sm text-gray-600">
                              <span>Rows per page:</span>
                              <select
                                value={invoicesPerPage}
                                onChange={(e) => {
                                  const newSize = Number(e.target.value);
                                  setInvoicesPerPage(newSize);
                                  setInvoicePage(1);
                                  loadInvoices(1, invoiceSearch, newSize);
                                }}
                                className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm font-medium focus:ring-2 focus:ring-emerald-500"
                              >
                                {INVOICE_PAGE_SIZE_OPTIONS.map(size => (
                                  <option key={size} value={size}>{size}</option>
                                ))}
                              </select>
                              <span className="text-gray-400">|</span>
                              <span>
                                {Math.min((invoicePage - 1) * invoicesPerPage + 1, invoiceTotal)}–{Math.min(invoicePage * invoicesPerPage, invoiceTotal)} of {invoiceTotal} invoices
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => { const p = Math.max(1, invoicePage - 1); setInvoicePage(p); loadInvoices(p, invoiceSearch, invoicesPerPage); }}
                                disabled={invoicePage === 1}
                                className="px-3 py-1.5 text-sm border rounded-lg disabled:opacity-40 hover:bg-gray-100 transition font-medium"
                              >
                                ← Prev
                              </button>
                              <span className="text-sm font-semibold text-gray-700">Page {invoicePage} / {Math.ceil(invoiceTotal / invoicesPerPage) || 1}</span>
                              <button
                                onClick={() => { const p = Math.min(Math.ceil(invoiceTotal / invoicesPerPage), invoicePage + 1); setInvoicePage(p); loadInvoices(p, invoiceSearch, invoicesPerPage); }}
                                disabled={invoicePage >= Math.ceil(invoiceTotal / invoicesPerPage)}
                                className="px-3 py-1.5 text-sm border rounded-lg disabled:opacity-40 hover:bg-gray-100 transition font-medium"
                              >
                                Next →
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {isPreviewOpen && selectedInvoice && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-lg shadow-xl max-w-5xl w-full max-h-[90vh] overflow-y-auto">
              <div className="p-6 border-b flex justify-between items-center sticky top-0 bg-white z-10">
                <h3 className="text-xl font-bold text-gray-800">
                  Invoice Details - {selectedInvoice.po_number}
                </h3>
                <button
                  onClick={() => setIsPreviewOpen(false)}
                  className="text-gray-500 hover:text-gray-700"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
              
              <div className="p-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                  <div>
                    <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">Vendor Details</h4>
                    <div className="bg-gray-50 p-4 rounded-lg">
                      <p className="font-bold text-lg text-gray-800">{selectedInvoice.vendor?.name}</p>
                      <p className="text-gray-600">Code: {selectedInvoice.vendor?.vendor_code}</p>
                    </div>
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">Invoice Info</h4>
                    <div className="bg-gray-50 p-4 rounded-lg space-y-4">
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <div className="text-gray-500 text-xs uppercase font-semibold">Order Date</div>
                          <div className="font-semibold text-gray-800">{new Date(selectedInvoice.order_date).toLocaleDateString()}</div>
                        </div>
                        <div>
                          <div className="text-gray-500 text-xs uppercase font-semibold">Invoice Date</div>
                          <div className="font-semibold text-gray-800">{selectedInvoice.vendor_invoice_date ? new Date(selectedInvoice.vendor_invoice_date).toLocaleDateString() : '-'}</div>
                        </div>
                        <div>
                          <div className="text-gray-500 text-xs uppercase font-semibold">Vendor</div>
                          <div className="font-semibold text-gray-800">{selectedInvoice.vendor?.name}</div>
                        </div>
                        <div>
                          <div className="text-gray-500 text-xs uppercase font-semibold">Invoice Number</div>
                          <div className="font-semibold text-gray-800">{selectedInvoice.invoice_number}</div>
                        </div>
                      </div>
                      <div className="flex justify-between items-center pt-2 border-t border-gray-200">
                        {permissions.can_view_cost && (
                          <span className="font-bold text-emerald-600 text-lg">
                            ₹{Math.round(Number(selectedInvoice.total_amount || 0)).toLocaleString('en-IN')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {selectedInvoice.notes && (
                  <div className="mb-8">
                    <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">Notes</h4>
                    <div className="bg-yellow-50 p-4 rounded-lg text-gray-700 border border-yellow-100">
                      {selectedInvoice.notes}
                    </div>
                  </div>
                )}

                <div>
                  <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4">Invoice Items</h4>
                  <div className="overflow-x-auto border rounded-lg">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50 border-b">
                        <tr>
                          <th className="px-4 py-3 text-left font-semibold text-gray-700">Design</th>
                          <th className="px-4 py-3 text-left font-semibold text-gray-700">HSN</th>
                          <th className="px-4 py-3 text-left font-semibold text-gray-700">Details</th>
                          <th className="px-4 py-3 text-right font-semibold text-gray-700">Qty</th>
                          {permissions.can_view_cost && (
                            <th className="px-4 py-3 text-right font-semibold text-gray-700">Cost</th>
                          )}
                          {permissions.can_view_mrp && (
                            <th className="px-4 py-3 text-right font-semibold text-gray-700">MRP</th>
                          )}
                          {permissions.can_view_cost && (
                            <th className="px-4 py-3 text-right font-semibold text-gray-700">Total</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {selectedInvoiceItems.map((item, idx) => (
                          <tr key={idx} className="hover:bg-gray-50">
                            <td className="px-4 py-3 font-medium">{item.design_no}</td>
                            <td className="px-4 py-3 text-sm text-gray-600">{item.hsn_code || '-'}</td>
                            <td className="px-4 py-3 text-xs">
                              <div className="font-semibold">{item.product_group?.name}</div>
                              <div className="text-gray-600">{item.color?.name} - {item.size?.name}</div>
                            </td>
                            <td className="px-4 py-3 text-right font-medium">{item.quantity}</td>
                            {permissions.can_view_cost && (
                              <td className="px-4 py-3 text-right">₹{item.cost_per_item}</td>
                            )}
                            {permissions.can_view_mrp && (
                              <td className="px-4 py-3 text-right">₹{item.mrp}</td>
                            )}
                            {permissions.can_view_cost && (
                              <td className="px-4 py-3 text-right font-bold text-gray-800">₹{Number(item.cost_per_item * item.quantity).toFixed(2)}</td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-gray-50 border-t">
                        <tr className="border-b">
                          <td colSpan={2} className="px-4 py-2 text-right font-medium text-gray-600">Items Total:</td>
                          <td className="px-4 py-2 text-right font-medium text-gray-700">{selectedInvoiceItems.reduce((sum, item) => sum + item.quantity, 0)}</td>
                          {permissions.can_view_cost ? (
                            <>
                              <td colSpan={2}></td>
                              <td className="px-4 py-2 text-right font-medium text-gray-700">
                                 ₹{selectedInvoiceItems.reduce((sum, item) => sum + (item.cost_per_item * item.quantity), 0).toFixed(2)}
                              </td>
                            </>
                          ) : (
                            <td colSpan={1}></td>
                          )}
                        </tr>
                        {permissions.can_view_cost && (
                          <>
                            {(Number(selectedInvoice.ledger_discount) > 0) && (
                              <tr className="text-red-600 border-b">
                                <td colSpan={5} className="px-4 py-2 text-right font-medium text-sm">Ledger Discount (-):</td>
                                <td className="px-4 py-2 text-right font-medium text-sm">- ₹{Number(selectedInvoice.ledger_discount).toFixed(2)}</td>
                              </tr>
                            )}
                            {(Number(selectedInvoice.ledger_freight) > 0) && (
                              <tr className="text-blue-600 border-b">
                                <td colSpan={5} className="px-4 py-2 text-right font-medium text-sm">Freight (+):</td>
                                <td className="px-4 py-2 text-right font-medium text-sm">+ ₹{Number(selectedInvoice.ledger_freight).toFixed(2)}</td>
                              </tr>
                            )}
                            {(Number(selectedInvoice.total_amount) !== Number(selectedInvoice.taxable_value) + Number(selectedInvoice.ledger_freight || 0)) && (
                              <tr className="text-emerald-700 border-b bg-emerald-50/30">
                                <td colSpan={5} className="px-4 py-2 text-right font-bold text-sm">Total GST (Calculated):</td>
                                <td className="px-4 py-2 text-right font-bold text-sm">
                                  + ₹{(Number(selectedInvoice.total_amount) - Number(selectedInvoice.taxable_value || 0) - Number(selectedInvoice.ledger_freight || 0)).toFixed(2)}
                                </td>
                              </tr>
                            )}
                            <tr>
                              <td colSpan={2} className="px-4 py-3 text-right font-black text-gray-900 uppercase tracking-wider">Grand Total:</td>
                              <td colSpan={3}></td>
                              <td className="px-4 py-3 text-right font-black text-2xl text-emerald-700">
                                ₹{Math.round(Number(selectedInvoice.total_amount)).toLocaleString('en-IN')}
                              </td>
                            </tr>
                          </>
                        )}
                      </tfoot>
                    </table>
                  </div>
                </div>
              </div>

              <div className="p-6 border-t bg-gray-50 flex justify-end gap-3">
                {!isVendor && (
                  <Button
                    onClick={handlePrintBarcodes}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-2"
                  >
                    <Printer className="w-5 h-5" />
                    Print Barcodes
                  </Button>
                )}
                <button
                  onClick={() => setIsPreviewOpen(false)}
                  className="px-6 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300 font-medium"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  const handleInvoiceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingInvoice(true);
    try {
      const reader = new FileReader();
      reader.onloadend = () => {
        setInvoiceAttachment(reader.result as string);
        setInvoiceFileName(file.name);
        setUploadingInvoice(false);
      };
      reader.readAsDataURL(file);
    } catch (err) {
      setError('Failed to upload invoice');
      setUploadingInvoice(false);
    }
  };

  const handleExistingDesignSelect = (designId: string) => {
    const design = existingDesigns.find(d => d.id === designId);
    if (design) {
      setCurrentItem({
        design_no: design.design_no,
        product_group: design.product_group?.id || '',
        floor_id: design.floor || '',
        color: design.color?.id || '',
        sizes: [],
        cost_per_item: '',
        mrp_markup_percent: '',
        mrp: '',
        gst_logic: design.gst_logic,
        barcodes_per_item: design.barcodes_per_item || 1,
        image_url: design.photos?.join(',') || '',
        description: design.description || '',
        order_number: '',
        hsn_code: design.hsn_code || '',
      });
    }
  };



  const editItem = (index: number) => {
    const item = items[index];
    setCurrentItem(item);
    
    // Ensure all sizes from master data are present, even if quantity is 0
    const multiplier = item.barcodes_per_item || 1;
    const mergedSizes = sizes.map(s => {
      const existing = item.sizes.find(is => is.size === s.id);
      const qty = existing ? existing.quantity : 0;
      return {
        size: s.id,
        quantity: qty,
        print_quantity: existing ? (existing.print_quantity ?? (qty * multiplier)) : 0
      };
    });
    
    setNewItemSizes(mergedSizes);
    setEditingIndex(index);
    setShowItemForm(true);

    const design = existingDesigns.find(d => d.design_no === item.design_no);
    if (design) {
      setSelectedDesignId(design.id);
      setItemMode('existing');
    } else {
      setItemMode('new');
    }

    // Scroll to the item form
    setTimeout(() => {
      itemFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  };

  const addItemToList = () => {
    if (!currentItem.design_no || !currentItem.product_group) {
      setError('Please fill all required fields except color');
      return;
    }
    if (!currentItem.image_url && !editingInvoiceId) {
      setError('Please add a product image for this item');
      return;
    }

    const cost = parseFloat(currentItem.cost_per_item) || 0;
    const mrp = parseFloat(currentItem.mrp) || 0;
    const markup = parseFloat(currentItem.mrp_markup_percent) || 0;

    if (!cost || cost <= 0) {
      setError('Please enter a valid cost per item');
      return;
    }

    if (!mrp || mrp <= 0) {
      setError('Please enter a valid MRP');
      return;
    }

    const sizesWithQty = newItemSizes.filter(s => s.quantity > 0);
    if (sizesWithQty.length === 0) {
      setError('Please add at least one size with quantity');
      return;
    }

    const barcodesPerItem = parseInt(currentItem.barcodes_per_item) || 1;

    const sizesWithPrintQty = sizesWithQty.map(s => ({
      ...s,
      print_quantity: s.quantity * barcodesPerItem
    }));

    const newItem = {
      ...currentItem,
      cost_per_item: cost,
      mrp: mrp,
      mrp_markup_percent: markup,
      barcodes_per_item: barcodesPerItem,
      sizes: sizesWithPrintQty,
    } as PurchaseItem;

    if (editingIndex !== null) {
      const updatedItems = [...items];
      updatedItems[editingIndex] = newItem;
      setItems(updatedItems);
      setEditingIndex(null);
    } else {
      setItems([...items, newItem]);
    }

    // Also update the local master designs cache to keep UI consistent
    setExistingDesigns(prev => prev.map(d => {
      if (d.design_no === newItem.design_no) {
        return {
          ...d,
          mrp: newItem.mrp,
          barcodes_per_item: newItem.barcodes_per_item,
          gst_logic: newItem.gst_logic,
          description: newItem.description || d.description,
          hsn_code: newItem.hsn_code || d.hsn_code
        };
      }
      return d;
    }));

    setCurrentItem({
      design_no: '',
      product_group: '',
      floor_id: '',
      color: '',
      barcodes_per_item: 1,
      sizes: [],
      cost_per_item: 0,
      mrp_markup_percent: 100,
      mrp: 0,
      gst_logic: 'AUTO_5_18',
      image_url: '',
      description: '',
      order_number: '',
      payout_code: '',
    });
    setSelectedDesignId('');
    setNewItemSizes(sizes.map(s => ({ size: s.id, quantity: 0, print_quantity: 0 })));
    setShowItemForm(false);
    setError('');
  };

  const removeItem = (index: number) => {
    setItems(items.filter((_, i) => i !== index));
  };

  const generateBarcodePreview = async () => {
    if (!selectedVendor || items.length === 0) {
      setError('Please add items before previewing barcodes');
      return;
    }

    try {
      const previews: BarcodePreview[] = [];
      const vendor = vendors.find(v => v.id === selectedVendor);
      const vendorCode = vendor?.vendor_code || 'VND';

      let previewCounter = 1;

      for (const item of items) {
        for (const sizeQty of item.sizes) {
          if (sizeQty.quantity <= 0) continue;

          const productGroup = productGroups.find(g => g.id === item.product_group);
          const groupCode = productGroup?.group_code || (productGroup?.name ? String(productGroup.name).slice(0, 2).toUpperCase() : 'PG');
          const color = colors.find(c => c.id === item.color);
          const size = sizes.find(s => s.id === sizeQty.size);

          const mockBarcodeNumber = String(previewCounter).padStart(8, '0');
          previewCounter++;

          const colorCode = color?.color_code || '';
          const designPart = colorCode ? `${item.design_no}-${colorCode}` : item.design_no;
          const encodedPrice = encodeCostForVendor(item.cost_per_item, 'CRAZY WOMEN');
          const parts = [
            groupCode,
            designPart,
            vendorCode,
            encodedPrice,
            mockBarcodeNumber,
          ].filter(Boolean);
          const structuredBarcode = parts.join('-');

          previews.push({
            barcode_8digit: mockBarcodeNumber,
            barcode_structured: structuredBarcode,
            design_no: item.design_no,
            product_group: productGroup?.name || '',
            color: color?.name || '',
            size: size?.name || '',
            quantity: sizeQty.quantity,
            print_quantity: sizeQty.print_quantity ?? sizeQty.quantity,
            cost: item.cost_per_item,
            mrp: item.mrp,
            order_number: item.order_number || '',
            hsn_code: item.hsn_code || '',
            payout_code: item.payout_code || '',
          });
        }
      }

      setBarcodePreviewList(previews);
      setShowBarcodePreview(true);
      setError('');
    } catch (err: any) {
      console.error('Error generating preview:', err);
      setError('Failed to generate barcode preview: ' + err.message);
    }
  };

  const savePurchaseOrder = async () => {
    if (!selectedVendor) { setError('Please select a vendor'); return; }
    if (items.length === 0) { setError('Please add at least one item'); return; }
    if (!vendorInvoiceNumber) { setError('Please enter vendor invoice number'); return; }
    if (!taxableValue) { setError('Please enter taxable value'); return; }

    setLoading(true);
    setError('');

    try {
      const vendor = vendors.find(v => v.id === selectedVendor);
      const vendorCode = vendor?.vendor_code || 'VND';

      const itemsTotal = calculateTotal();
      const discountAmt = parseFloat(ledgerDiscount) || 0;
      const freightAmt = parseFloat(ledgerFreight) || 0;
      const totalItems = items.reduce((sum, item) => sum + getTotalQuantity(item), 0);
      const parsedManualGST = parseFloat(manualGST);
      const finalGST = (!isNaN(parsedManualGST) && manualGST !== '') ? parsedManualGST : calculatedGST;
      const grandTotal = Math.round(itemsTotal - discountAmt + freightAmt + finalGST);

      const payload = {
        vendor: selectedVendor,
        vendor_code: vendorCode,
        order_date: orderDate,
        vendor_invoice_date: vendorInvoiceDate,
        invoice_number: vendorInvoiceNumber,
        notes: notes || null,
        taxable_value: parseFloat(taxableValue),
        total_amount: grandTotal,
        total_items: totalItems,
        gst_type: gstType || null,
        ledger_discount: discountAmt > 0 ? discountAmt : null,
        ledger_freight: freightAmt > 0 ? freightAmt : null,
        ledger_freight_gst_rate: freightAmt > 0 ? ledgerFreightGstRate : null,
        manual_gst_amount: (manualGST !== '' && !isNaN(parseFloat(manualGST))) ? parseFloat(manualGST) : null,
        vendor_invoice_attachment: invoiceAttachment || null,
        po_id: selectedPOId,
        items: items.map(item => ({
          design_no: item.design_no,
          product_group: item.product_group,
          color: item.color && item.color !== '' ? item.color : undefined,
          floor_id: (item.floor_id && typeof item.floor_id === 'object') 
            ? (item.floor_id as any).id 
            : (item.floor_id && item.floor_id !== '' ? item.floor_id : undefined),
          sizes: item.sizes.filter(s => s.quantity > 0),
          cost_per_item: item.cost_per_item,
          mrp: item.mrp,
          mrp_markup_percent: item.mrp_markup_percent,
          gst_logic: item.gst_logic,
          image_url: item.image_url || undefined,
          description: item.description || undefined,
          order_number: item.order_number || undefined,
          barcodes_per_item: item.barcodes_per_item || 1,
          payout_code: item.payout_code || undefined,
          hsn_code: item.hsn_code || undefined,
        })),
      };

      const apiBase = (import.meta.env.VITE_API_URL as string) || 'http://localhost:3000';
      const res = await fetch(`${apiBase}/api/purchases/bulk-save`, {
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

      const result = await res.json();
      const po = result.data || result;

      setSuccess(`Purchase Invoice ${po.po_number} created successfully! ${totalItems} items added to inventory.`);
      setSavedPOId(po.id);

      setItems([]);
      setTaxableValue('');
      setVendorInvoiceNumber('');
      setInvoiceAttachment('');
      setLedgerDiscount('');
      setLedgerFreight('');
      setManualGST('');
      setLedgerFreightGstRate(5);

      await loadInvoices();
      setTimeout(() => setSuccess(''), 5000);
    } catch (err: any) {
      console.error('Error saving purchase invoice:', err);
      setError(err.message || 'Failed to create purchase invoice');
    } finally {
      setLoading(false);
    }
  };


  const handleLoadPurchaseOrder = async () => {
    if (!poNumberInput.trim()) { return; }
    setPoLoading(true);
    setError('');
    setSuccess('');
    try {
      const { data: po, error: poError } = await supabase
        .from('purchase_orders')
        .select('id, po_number, vendor, order_date, notes, invoice_number, vendor_invoice_date')
        .eq('po_number', poNumberInput.trim())
        .maybeSingle();
      if (poError) throw poError;
      if (!po) { setError('Purchase Order not found'); return; }
      let vId = '';
      if (po.vendor) {
        vId = typeof po.vendor === 'object' ? po.vendor?.id : po.vendor;
        setSelectedVendor(vId);
      }
      setOrderDate(safeDateFormat(po.order_date) || new Date().toISOString().split('T')[0]);
      setVendorInvoiceDate(safeDateFormat(po.vendor_invoice_date) || safeDateFormat(po.order_date) || new Date().toISOString().split('T')[0]);
      if (po.invoice_number && !vendorInvoiceNumber) setVendorInvoiceNumber(po.invoice_number);
      if (po.notes && !notes) setNotes(po.notes);
      setSelectedPOId(po.id);

      // Fetch remaining items from backend instead of all items via Supabase
      const apiBase = (import.meta.env.VITE_API_URL as string) || 'http://localhost:3000';
      const itemsRes = await fetch(`${apiBase}/api/purchases/orders/${po.id}/remaining-items`, {
        headers: {
          'Authorization': `Bearer ${getToken() || ''}`,
        },
      });

      if (!itemsRes.ok) throw new Error('Failed to fetch remaining items from order');
      const { data: poItems } = await itemsRes.json();

      if (!poItems || poItems.length === 0) { setError('This purchase order has no remaining items to receive'); return; }

      // Also load existing designs to match metadata if columns are empty
      const { data: masters } = await supabase
        .from('product_masters')
        .select('*')
        .eq('vendor', vId)
        .limit(10000);

      // Group items by Design/Group/Color
      const groupedMap = new Map<string, any>();

      for (const poi of poItems) {
        const poiGroupId = typeof poi.product_group === 'object' ? poi.product_group?.id : poi.product_group;
        const poiColorId = typeof poi.color === 'object' ? poi.color?.id : poi.color;
        const poiSizeId = typeof poi.size === 'object' ? poi.size?.id : poi.size;

        const key = `${poi.design_no}__${poiGroupId}__${poiColorId || ''}`.toUpperCase();

        if (!groupedMap.has(key)) {
          const master = masters?.find((m: any) => 
            m.design_no?.trim().toUpperCase() === poi.design_no?.trim().toUpperCase() &&
            (poiGroupId ? m.product_group === poiGroupId : true)
          );

          const cost = parseFloat(poi.rate?.toString()) || 0;
          const mrp = parseFloat(poi.mrp?.toString()) || master?.mrp || 0;

          groupedMap.set(key, {
            design_no: poi.design_no || '',
            product_group: poiGroupId || master?.product_group || '',
            color: poiColorId || master?.color || '',
            sizes: [],
            cost_per_item: cost,
            mrp: mrp,
            mrp_markup_percent: cost > 0 ? Math.round(((mrp - cost) / cost) * 100) : 100,
            gst_logic: master?.gst_logic || 'AUTO_5_18',
            image_url: poi.image_url || master?.photos?.[0] || '',
            description: poi.product_description || master?.description || '',
            order_number: po.po_number || '',
            barcodes_per_item: master?.barcodes_per_item || 1,
            hsn_code: poi.hsn_code || master?.hsn_code || '',
            payout_code: poi.payout_code || master?.payout_code || '',
          });
        }

        const item = groupedMap.get(key);
        if (poiSizeId) {
          item.sizes.push({
            size: poiSizeId,
            quantity: poi.quantity || 0,
            print_quantity: (poi.quantity || 0) * (item.barcodes_per_item || 1)
          });
        } else if (Number(poi.quantity) > 0) {
          // Fallback for legacy data without size ID
          const fallbackSizeId = sizes[0]?.id;
          if (fallbackSizeId) {
            item.sizes.push({
              size: fallbackSizeId,
              quantity: Number(poi.quantity),
              print_quantity: Number(poi.quantity) * (item.barcodes_per_item || 1)
            });
          }
        }
      }

      const mappedItems: PurchaseItem[] = Array.from(groupedMap.values());
      setItems(mappedItems);
      
      // Calculate taxable value
      const totalTaxable = mappedItems.reduce((sum, item) => sum + (item.cost_per_item * item.sizes.reduce((s, sq) => s + sq.quantity, 0)), 0);
      setTaxableValue(totalTaxable.toString());

      setSuccess(`Purchase Order ${po.po_number} loaded. ${mappedItems.length} items populated.`);
      setTimeout(() => setSuccess(''), 5000);
    } catch (err: any) {
      setError(err.message || 'Failed to load purchase order');
    } finally {
      setPoLoading(false);
    }
  };

  const updatePurchaseOrder = async () => {
    if (!editingInvoiceId) return;
    if (!selectedVendor) { setError('Please select a vendor'); return; }
    if (items.length === 0) { setError('Please add at least one item'); return; }
    if (!vendorInvoiceNumber) { setError('Please enter vendor invoice number'); return; }
    if (!taxableValue) { setError('Please enter taxable value'); return; }

    setLoading(true);
    setError('');

    try {
      const vendorRow = vendors.find(v => v.id === selectedVendor);
      const vendorCode = vendorRow?.vendor_code || 'VND';

      const itemsTotal = calculateTotal();
      const discountAmt = parseFloat(ledgerDiscount) || 0;
      const freightAmt = parseFloat(ledgerFreight) || 0;
      const totalItems = items.reduce((sum, item) => sum + getTotalQuantity(item), 0);
      const parsedManualGST = parseFloat(manualGST);
      const finalGST = (!isNaN(parsedManualGST) && manualGST !== '') ? parsedManualGST : calculatedGST;
      const grandTotal = Math.round(itemsTotal - discountAmt + freightAmt + finalGST);

      const payload = {
        vendor: selectedVendor,
        vendor_code: vendorCode,
        order_date: orderDate,
        vendor_invoice_date: vendorInvoiceDate,
        invoice_number: vendorInvoiceNumber,
        notes: notes || null,
        taxable_value: parseFloat(taxableValue),
        total_amount: grandTotal,
        total_items: totalItems,
        gst_type: gstType || null,
        ledger_discount: discountAmt > 0 ? discountAmt : null,
        ledger_freight: freightAmt > 0 ? freightAmt : null,
        ledger_freight_gst_rate: freightAmt > 0 ? ledgerFreightGstRate : null,
        manual_gst_amount: (manualGST !== '' && !isNaN(parseFloat(manualGST))) ? parseFloat(manualGST) : null,
        vendor_invoice_attachment: invoiceAttachment || null,
        original_quantities: originalInvoiceQuantities,
        items: items.map(item => ({
          design_no: item.design_no,
          product_group: item.product_group,
          color: item.color && item.color !== '' ? item.color : undefined,
          floor_id: (item.floor_id && typeof item.floor_id === 'object') 
            ? (item.floor_id as any).id 
            : (item.floor_id && item.floor_id !== '' ? item.floor_id : undefined),
          sizes: item.sizes.filter(s => s.quantity > 0),
          cost_per_item: item.cost_per_item,
          mrp: item.mrp,
          mrp_markup_percent: item.mrp_markup_percent,
          gst_logic: item.gst_logic,
          image_url: item.image_url || undefined,
          description: item.description || undefined,
          order_number: item.order_number || undefined,
          barcodes_per_item: item.barcodes_per_item || 1,
          payout_code: item.payout_code || undefined,
          hsn_code: item.hsn_code || undefined,
        })),
      };

      const apiBase = (import.meta.env.VITE_API_URL as string) || 'http://localhost:3000';
      const res = await fetch(`${apiBase}/api/purchases/bulk-save/${editingInvoiceId}`, {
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

      const result = await res.json();
      const po = result.data || result;

      setSuccess(`Purchase Invoice ${po.po_number} updated successfully and inventory adjusted.`);
      setSavedPOId(editingInvoiceId);
      setOriginalInvoiceQuantities({});
      await loadInvoices();
    } catch (err: any) {
      console.error('Error updating purchase invoice:', err);
      setError(err.message || 'Failed to update purchase invoice');
    } finally {
      setLoading(false);
    }
  };

    const detectGstType = (vendorId: string, vendorsList: any[]) => {
      const vendor = vendorsList.find(v => v.id === vendorId);
      if (!vendor) return;

      // 1. Try GSTIN first (most reliable)
      if (vendor.gstin && vendor.gstin.length >= 2) {
        const stateCode = vendor.gstin.substring(0, 2);
        if (stateCode === '08') {
          setGstType('CGST_SGST');
          return;
        } else if (/^\d{2}$/.test(stateCode)) {
          // If it's 2 digits and not 08, it's definitely interstate (IGST)
          setGstType('IGST');
          return;
        }
      }

      // 2. Fallback to State name
      if (vendor.state) {
        const state = vendor.state.toLowerCase().trim();
        const rajasthanAliases = ['rajasthan', 'rj', 'raj', 'rajasthan '];
        if (rajasthanAliases.includes(state)) {
          setGstType('CGST_SGST');
        } else {
          setGstType('IGST');
        }
      }
    };

  return (
    <div className="max-w-7xl mx-auto">
      <Card className="mt-4">
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div className="flex items-center">
            <FileText className="w-8 h-8 text-emerald-600 mr-3" />
            <div>
              <CardTitle>Purchase Invoice</CardTitle>
              <CardDescription>Create purchase orders and generate barcodes</CardDescription>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => {
                resetForm();
                setShowForm(false);
                loadInvoices();
              }}
              className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 flex items-center gap-2 font-medium text-sm transition-colors"
            >
              <X className="w-4 h-4" />
              Cancel
            </button>
            {items.length > 0 && (
              <Button
                onClick={generateBarcodePreview}
                variant="secondary"
                className="flex items-center gap-2"
              >
                <Eye className="w-5 h-5" />
                Preview Barcodes
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            <div>
              <Label className="mb-2 block">
                Vendor <span className="text-red-500">*</span>
              </Label>
              <select
                value={selectedVendor}
                onChange={(e) => {
                  if (e.target.value === 'ADD_NEW') {
                    setShowVendorModal(true);
                  } else {
                    setSelectedVendor(e.target.value);
                    detectGstType(e.target.value, vendors);
                  }
                }}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                required
              >
                <option value="">Select Vendor</option>
                <option value="ADD_NEW" className="font-bold text-blue-600">+ Add New Vendor...</option>
                {vendors.map((vendor) => (
                  <option key={vendor.id} value={vendor.id}>
                    {vendor.name} ({vendor.vendor_code})
                  </option>
                ))}
              </select>

              <VendorAddModal
                isOpen={showVendorModal}
                onClose={() => setShowVendorModal(false)}
                onSuccess={(newVendor) => {
                  setVendors(prev => [...prev, newVendor].sort((a, b) => a.name.localeCompare(b.name)));
                  setSelectedVendor(newVendor.id);
                  detectGstType(newVendor.id, [...vendors, newVendor]);
                  setShowVendorModal(false);
                }}
              />
            </div>

            <div>
              <Label className="mb-2 block">Purchase Order (optional)</Label>
              <div className="flex gap-2">
                <select
                  value={poNumberInput}
                  onChange={(e) => setPoNumberInput(e.target.value)}
                  className="flex-1 px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                  disabled={!selectedVendor || poLoading}
                >
                  <option value="">
                    {selectedVendor ? 'Select Purchase Order' : 'Select vendor first'}
                  </option>
                  {vendorPOs.map(po => (
                    <option key={po.id} value={po.po_number}>
                      {po.po_number} - {new Date(po.order_date).toLocaleDateString()} - {po.status}
                    </option>
                  ))}
                </select>

              <Button
                type="button"
                onClick={handleLoadPurchaseOrder}
                disabled={!poNumberInput.trim() || poLoading}
                className="flex items-center"
              >
                {poLoading ? 'Loading...' : 'Load'}
              </Button>
            </div>
          </div>

          <div>
            <Label className="mb-2 block">
              Vendor Invoice Number <span className="text-red-500">*</span>
            </Label>
            <Input
              type="text"
              value={vendorInvoiceNumber}
              onChange={(e) => setVendorInvoiceNumber(e.target.value)}
              placeholder="INV-2024-001"
            />
          </div>

          <div>
            <Label className="mb-2 block">Vendor Invoice Date</Label>
            <Input
              type="date"
              value={vendorInvoiceDate}
              onChange={(e) => setVendorInvoiceDate(e.target.value)}
            />
          </div>

          <div>
            <Label className="mb-2 block">Order Date</Label>
            <Input
              type="date"
              value={orderDate}
              onChange={(e) => setOrderDate(e.target.value)}
            />
          </div>
        </div>

        <div className="mb-6">
          <Label className="mb-2 block">Vendor Invoice Attachment</Label>
          <div className="flex gap-2">
            <Input
              type="text"
              value={invoiceFileName || (invoiceAttachment ? 'Invoice uploaded' : '')}
              readOnly
              className="flex-1 bg-gray-50"
              placeholder="No invoice attached"
            />
            {invoiceAttachment && (
              <a
                href={invoiceAttachment}
                download={invoiceFileName || 'invoice'}
                className="inline-flex items-center justify-center whitespace-nowrap rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
              >
                <Eye className="w-5 h-5 mr-2" />
                View
              </a>
            )}
            <label className="inline-flex items-center justify-center whitespace-nowrap rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 cursor-pointer">
              <Upload className="w-5 h-5 mr-2" />
              Upload
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={handleInvoiceUpload}
                className="hidden"
                disabled={uploadingInvoice}
              />
            </label>
            <Button
              type="button"
              onClick={() => openCamera('invoice')}
              className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 flex items-center shadow-md"
              disabled={uploadingInvoice}
            >
              <Upload className="w-5 h-5 mr-2" />
              Take Photo
            </Button>
          </div>
        </div>

        <div className="border-t-2 border-gray-200 pt-6 mb-6">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-xl font-bold text-gray-800">Purchase Items</h3>
            <Button
              onClick={() => {
                setShowItemForm(!showItemForm);
                setEditingIndex(null);
                setCurrentItem({
                  design_no: '',
                  product_group: '',
                  color: '',
                  sizes: [],
                  cost_per_item: 0,
                  mrp_markup_percent: 100,
                  mrp: 0,
                  gst_logic: 'AUTO_5_18',
                  image_url: '',
                  description: '',
                  order_number: '',
                  barcodes_per_item: 1,
                });
                setNewItemSizes(sizes.map(s => ({ size: s.id, quantity: 0, print_quantity: 0 })));
              }}
              className="flex items-center gap-2 shadow-md"
            >
              <Plus className="w-5 h-5 mr-2" />
              Add Item
            </Button>
          </div>

          {showItemForm && (
            <div ref={itemFormRef} className="bg-gradient-to-br from-gray-50 to-gray-100 p-6 rounded-lg mb-6 border-2 border-emerald-200 shadow-md">
              <div className="flex justify-between items-center mb-4">
                <h4 className="text-lg font-bold text-gray-800">
                  {editingIndex !== null ? 'Edit Item' : 'Add New Item'}
                </h4>
                <button
                  onClick={() => {
                    setShowItemForm(false);
                    setEditingIndex(null);
                  }}
                  className="text-gray-500 hover:text-gray-700"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="mb-4">
                <div className="flex gap-4 mb-4">
                  <label className="flex items-center bg-white px-4 py-2 rounded-lg border-2 border-emerald-300 cursor-pointer hover:bg-emerald-50">
                    <input
                      type="radio"
                      value="existing"
                      checked={itemMode === 'existing'}
                      onChange={(e) => setItemMode(e.target.value as 'existing')}
                      className="mr-2 text-emerald-600"
                    />
                    <span className="font-medium text-gray-700">Select Existing Design</span>
                  </label>
                  <label className="flex items-center bg-white px-4 py-2 rounded-lg border-2 border-purple-300 cursor-pointer hover:bg-purple-50">
                    <input
                      type="radio"
                      value="new"
                      checked={itemMode === 'new'}
                      onChange={(e) => setItemMode(e.target.value as 'new')}
                      className="mr-2 text-purple-600"
                    />
                    <span className="font-medium text-gray-700">Create New Design</span>
                  </label>
                </div>

                {itemMode === 'existing' && (
                  <div>
                    <Label className="mb-2 block">Select Design</Label>
                    {selectedVendor ? (
                      <SearchableSelect
                        options={existingDesigns}
                        value={selectedDesignId}
                        onChange={(id) => {
                          setSelectedDesignId(id);
                          handleExistingDesignSelect(id);
                        }}
                        placeholder="Search & Select Design..."
                        emptyMessage="No designs found for this vendor"
                      />
                    ) : (
                      <div className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg bg-gray-100 text-gray-400">
                        Select vendor first
                      </div>
                    )}
                    {!selectedVendor && (
                      <p className="text-xs text-orange-600 mt-1">Please select a vendor first</p>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                <div>
                  <Label className="mb-2 block">
                    Design Number <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    type="text"
                    value={currentItem.design_no}
                    onChange={(e) => handleItemFieldChange('design_no', e.target.value)}
                    placeholder="DN458"
                    disabled={itemMode === 'existing'}
                  />
                </div>

                <div>
                  <Label className="mb-2 block">
                    Product Group <span className="text-red-500">*</span>
                  </Label>
                  <select
                    value={currentItem.product_group}
                    onChange={(e) => handleItemFieldChange('product_group', e.target.value)}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
                    disabled={itemMode === 'existing'}
                  >
                    <option value="">Select</option>
                    {productGroups.map(pg => (
                      <option key={pg.id} value={pg.id}>{pg.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <Label className="mb-2 block">HSN Code</Label>
                  <Input
                    type="text"
                    value={currentItem.hsn_code || ''}
                    onChange={(e) => handleItemFieldChange('hsn_code', e.target.value)}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
                    placeholder="Auto-filled"
                  />
                </div>

                <div>
                  <Label className="mb-2 block">Floor</Label>
                  <select
                    value={currentItem.floor_id}
                    onChange={(e) => handleItemFieldChange('floor_id', e.target.value)}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">Default Floor</option>
                    {floors.map(f => (
                      <option key={f.id} value={f.id}>{f.name} ({f.floor_code})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <Label className="mb-2 block">Barcodes per Item</Label>
                  <Input
                    type="number"
                    min="1"
                    value={currentItem.barcodes_per_item === 0 ? '' : (currentItem.barcodes_per_item || '')}
                    onChange={(e) => handleItemFieldChange('barcodes_per_item', e.target.value === '' ? 1 : parseInt(e.target.value))}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
                  />
                  <p className="text-xs text-gray-500 mt-1">Number of labels to print for each item</p>
                </div>

                <div>
                  <Label className="mb-2 block">Color</Label>
                  <select
                    value={currentItem.color}
                    onChange={(e) => handleItemFieldChange('color', e.target.value)}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">Select</option>
                    {colors.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <Label className="mb-2 block">Order Number</Label>
                  <Input
                    type="text"
                    value={currentItem.order_number}
                    onChange={(e) => handleItemFieldChange('order_number', e.target.value)}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
                    placeholder="Optional"
                  />
                </div>

                {permissions.can_view_cost && (
                  <div>
                    <Label className="mb-2 block">
                      Cost Per Item <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={currentItem.cost_per_item}
                      onChange={(e) => handleItemFieldChange('cost_per_item', e.target.value)}
                      className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                )}

                {permissions.can_view_cost && (
                  <div>
                    <Label className="mb-2 block">
                      MRP Markup % <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={currentItem.mrp_markup_percent}
                      onChange={(e) => handleItemFieldChange('mrp_markup_percent', e.target.value)}
                      className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
                      placeholder="100"
                    />
                    <p className="text-xs text-gray-500 mt-1">Markup % before GST</p>
                  </div>
                )}

                {permissions.can_view_mrp && (
                  <div>
                    <Label className="mb-2 block">Calculated MRP (including GST)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={currentItem.mrp}
                      onChange={(e) => handleItemFieldChange('mrp', e.target.value)}
                      className="w-full px-4 py-2 border-2 border-emerald-300 rounded-lg bg-emerald-50 focus:ring-2 focus:ring-emerald-500"
                    />
                    <p className="text-xs text-emerald-600 mt-1">Auto: Cost × (1+Markup%) × (1+GST%)</p>
                  </div>
                )}

                {permissions.can_view_cost && (
                  <div>
                    <Label className="mb-2 block">GST Logic</Label>
                    <select
                      value={currentItem.gst_logic}
                      onChange={(e) => handleItemFieldChange('gst_logic', e.target.value as GSTType)}
                      className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="AUTO_5_18">AUTO (5% if &lt;2500, else 18%)</option>
                      <option value="FLAT_5">FLAT 5%</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="mb-4">
                <Label className="mb-2 block">Description</Label>
                <textarea
                  value={currentItem.description}
                  onChange={(e) => handleItemFieldChange('description', e.target.value)}
                  className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
                  rows={2}
                />
              </div>

              <div className="mb-4">
                <Label className="mb-2 block">
                  Product Image <span className="text-red-500">*</span>
                </Label>
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <Input
                      type="text"
                      value={currentItem.image_url ? 'Image added' : ''}
                      readOnly
                      className="flex-1 bg-gray-50"
                      placeholder="No image"
                    />
                    <label className="inline-flex items-center justify-center whitespace-nowrap rounded-md bg-secondary px-4 py-2 text-sm font-medium text-secondary-foreground shadow-sm transition-colors hover:bg-secondary/80 cursor-pointer">
                      <Upload className="w-5 h-5 mr-2" />
                      Upload
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        className="hidden"
                      />
                    </label>
                    <Button type="button" onClick={() => openCamera('item')} className="shadow-md">
                      Take Photo
                    </Button>
                  </div>
                  {currentItem.image_url && (
                    <div className="relative w-32 h-32 border-2 border-gray-300 rounded-lg overflow-hidden">
                      <img
                        src={currentItem.image_url}
                        alt="Product"
                        className="w-full h-full object-cover"
                      />
                      <Button
                        type="button"
                        onClick={clearImage}
                        title="Remove image"
                        size="icon"
                        variant="ghost"
                        className="absolute top-1 right-1 bg-white/80 hover:bg-white"
                      >
                        <X className="w-4 h-4 text-gray-700" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>

              <div className="mb-4">
                <Label className="mb-2 block">Size Quantities</Label>
                <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
                  {newItemSizes.map((sq, idx) => {
                    const size = sizes.find(s => s.id === sq.size);
                    return (
                      <div key={sq.size} className="bg-gray-50 p-2 rounded border border-gray-200">
                        <Label className="block text-xs font-bold text-gray-700 mb-1 text-center truncate" title={size?.name}>{size?.name}</Label>
                        <Input
                          type="number"
                          min="0"
                          value={sq.quantity || ''}
                          onChange={(e) => {
                            const val = parseInt(e.target.value) || 0;
                            const updated = [...newItemSizes];
                            updated[idx].quantity = val;
                            updated[idx].print_quantity = val * (currentItem.barcodes_per_item || 1);
                            setNewItemSizes(updated);
                          }}
                          className="w-full px-2 py-1 text-center font-bold"
                          placeholder="0"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setShowItemForm(false);
                    setEditingIndex(null);
                  }}
                >
                  Cancel
                </Button>
                <Button type="button" onClick={addItemToList} className="shadow-md">
                  {editingIndex !== null ? 'Update Item' : 'Add to List'}
                </Button>
              </div>
            </div>
          )}

          {items.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full border-2 border-gray-200">
                <thead className="bg-gradient-to-r from-emerald-100 to-teal-100">
                  <tr>
                    <th className="px-3 py-2 text-left text-xs font-bold text-gray-700 uppercase">Img</th>
                    <th className="px-3 py-2 text-left text-xs font-bold text-gray-700 uppercase">Design</th>
                    <th className="px-3 py-2 text-left text-xs font-bold text-gray-700 uppercase">HSN</th>
                    <th className="px-3 py-2 text-left text-xs font-bold text-gray-700 uppercase">Details</th>
                    <th className="px-3 py-2 text-center text-xs font-bold text-gray-700 uppercase">Sizes/Qty</th>
                    <th className="px-3 py-2 text-center text-xs font-bold text-gray-700 uppercase">Barcodes/Item</th>
                    <th className="px-3 py-2 text-center text-xs font-bold text-gray-700 uppercase">Total Print</th>
                    {permissions.can_view_cost && (
                      <th className="px-3 py-2 text-right text-xs font-bold text-gray-700 uppercase">Cost (Taxable)</th>
                    )}
                    {permissions.can_view_cost && (
                      <th className="px-3 py-2 text-center text-xs font-bold text-gray-700 uppercase">Markup %</th>
                    )}
                    {permissions.can_view_cost && (
                      <th className="px-3 py-2 text-center text-xs font-bold text-gray-700 uppercase">GST Rate</th>
                    )}
                    {permissions.can_view_mrp && (
                      <th className="px-3 py-2 text-right text-xs font-bold text-gray-700 uppercase">MRP</th>
                    )}
                    {permissions.can_view_cost && (
                      <th className="px-3 py-2 text-right text-xs font-bold text-gray-700 uppercase">Total Cost</th>
                    )}
                    {!isVendor && <th className="px-3 py-2 text-center text-xs font-bold text-gray-700 uppercase">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-gray-200">
                  {items.map((item, idx) => {
                    const totalQty = getTotalQuantity(item);
                    const totalCost = item.cost_per_item * totalQty;
                    const gstRate = item.gst_logic === 'FLAT_5' ? '5%' : (item.mrp < 2500 ? '5%' : '18%');

                    return (
                      <tr key={idx} className="hover:bg-emerald-50 transition-colors">
                        <td className="px-3 py-3">
                          {item.image_url ? (
                            <img
                              src={item.image_url}
                              alt={item.design_no}
                              className="w-12 h-12 object-cover rounded border border-gray-200"
                            />
                          ) : (
                            <div className="w-12 h-12 bg-gray-100 rounded border border-gray-200 flex items-center justify-center text-gray-400 text-xs">No img</div>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-bold text-gray-800">{item.design_no}</div>
                          {item.order_number && (
                            <div className="text-xs text-orange-600 font-semibold">Order: {item.order_number}</div>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <div className="text-sm font-medium text-gray-600">{item.hsn_code || '-'}</div>
                        </td>
                        <td className="px-3 py-3 text-sm">
                          <div>{productGroups.find(pg => pg.id === item.product_group)?.name}</div>
                          <div className="text-gray-600">{colors.find(c => c.id === item.color)?.name}</div>
                        </td>
                        <td className="px-3 py-3 text-center align-top">
                          <div className="inline-flex flex-wrap gap-1 justify-center">
                            {item.sizes
                              .filter(sq => sq.quantity > 0)
                              .map((sq, sqIdx) => (
                                <span
                                  key={sqIdx}
                                  className="bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full text-xs font-semibold border border-blue-200"
                                >
                                  {sizes.find(s => s.id === sq.size)?.name}: {sq.quantity}
                                </span>
                              ))}
                          </div>
                          <div className="text-xs font-bold text-gray-600 mt-1">
                            Total Qty: <span className="text-gray-800">{totalQty}</span>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-center">
                          <span className="font-bold text-blue-600">{item.barcodes_per_item || 1}</span>
                        </td>
                        <td className="px-3 py-3 text-center">
                          <div className="font-bold text-indigo-700">
                            {item.sizes.reduce((sum, s) => sum + (s.print_quantity ?? (s.quantity * (item.barcodes_per_item || 1))), 0)}
                          </div>
                          <div className="text-[10px] text-gray-500 italic">labels</div>
                        </td>
                        {permissions.can_view_cost && (
                          <td className="px-3 py-3 text-right font-semibold">₹{Number(item.cost_per_item).toFixed(2)}</td>
                        )}
                        {permissions.can_view_cost && (
                          <td className="px-3 py-3 text-center font-semibold text-purple-700">{Number(item.mrp_markup_percent)}%</td>
                        )}
                        {permissions.can_view_cost && (
                          <td className="px-3 py-3 text-center">
                            <span className={`px-2 py-1 rounded text-xs font-bold ${
                              gstRate === '5%' ? 'bg-green-100 text-green-800' : 'bg-orange-100 text-orange-800'
                            }`}>
                              {gstRate}
                            </span>
                          </td>
                        )}
                        {permissions.can_view_mrp && (
                          <td className="px-3 py-3 text-right font-bold text-emerald-700">₹{Number(item.mrp).toFixed(2)}</td>
                        )}
                        {permissions.can_view_cost && (
                          <td className="px-3 py-3 text-right font-bold text-gray-800">₹{Number(totalCost).toFixed(2)}</td>
                        )}
                        {!isVendor && (
                          <td className="px-3 py-3 text-center">
                            <div className="flex justify-center gap-2">
                              <button
                                onClick={() => editItem(idx)}
                                className="text-emerald-600 hover:text-emerald-700 p-1"
                                title="Edit"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => removeItem(idx)}
                                className="text-red-600 hover:text-red-700 p-1"
                                title="Delete"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Other Ledger Section */}
        {items.length > 0 && (
          <div className="border-t-2 border-gray-200 pt-6 mb-6">
            <h3 className="text-xl font-bold text-gray-800 mb-1">Other Ledger</h3>
            <p className="text-sm text-gray-500 mb-4">
              Discount reduces the taxable value. Freight is taxed at the selected GST rate and added separately.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Discount */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Discount (–)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-semibold">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={ledgerDiscount === '0' ? '' : (ledgerDiscount || '')}
                    onChange={(e) => {
                      setLedgerDiscount(e.target.value);
                    }}
                    className="w-full pl-8 pr-4 py-2 border-2 border-red-200 rounded-lg focus:ring-2 focus:ring-red-400 focus:border-red-400 bg-red-50"
                    placeholder="0.00"
                  />
                </div>
                {parseFloat(ledgerDiscount) > 0 && (
                  <p className="text-xs text-red-600 mt-1 font-medium">– ₹{parseFloat(ledgerDiscount).toFixed(2)} deducted from taxable value</p>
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
                    value={ledgerFreightGstRate}
                    onChange={(e) => {
                      setLedgerFreightGstRate(parseInt(e.target.value) as 5 | 18);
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
                      value={ledgerFreight === '0' ? '' : (ledgerFreight || '')}
                      onChange={(e) => {
                        setLedgerFreight(e.target.value);
                      }}
                      className="w-full pl-8 pr-4 py-2 border-2 border-blue-200 rounded-lg focus:ring-2 focus:ring-blue-400 focus:border-blue-400 bg-blue-50"
                      placeholder="0.00"
                    />
                  </div>
                </div>
                {parseFloat(ledgerFreight) > 0 && (
                  <p className="text-xs text-blue-700 mt-1 font-medium">
                    ₹{parseFloat(ledgerFreight).toFixed(2)} freight + {ledgerFreightGstRate}% GST
                    = <span className="font-bold">₹{((parseFloat(ledgerFreight) || 0) * ledgerFreightGstRate / 100).toFixed(2)}</span> freight GST
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="border-t-2 border-gray-200 pt-6 mb-6">
          <h3 className="text-xl font-bold text-gray-800 mb-4">GST Calculation</h3>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                GST Type <span className="text-red-500">*</span>
              </label>
              <select
                value={gstType}
                onChange={(e) => setGstType(e.target.value as GSTTransactionType)}
                className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
                title="Select GST Type: CGST+SGST for same state, IGST for different state"
              >
                <option value="CGST_SGST">CGST + SGST</option>
                <option value="IGST">IGST</option>
                <option value="FLAT_5">Flat 5% GST</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Taxable Value (Auto-Calculated) <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={taxableValue ? `₹${parseFloat(taxableValue).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '₹0.00'}
                readOnly
                className="w-full px-4 py-2 border-2 border-emerald-300 rounded-lg bg-emerald-50 font-bold"
                placeholder="Add items to calculate"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Calculated GST
              </label>
              <input
                type="text"
                value={`₹${calculatedGST.toFixed(2)}`}
                readOnly
                className="w-full px-4 py-2 border-2 border-emerald-300 rounded-lg bg-emerald-50 font-bold"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Manual GST Override
              </label>
              <input
                type="number"
                step="0.01"
                value={manualGST === '0' ? '' : (manualGST || '')}
                onChange={(e) => {
                  setManualGST(e.target.value);
                  setIsManualGSTOverridden(true);
                }}
                className="w-full px-4 py-2 border-2 border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-bold"
                placeholder="0.00"
              />
            </div>
          </div>
        </div>

        <div className="border-t-2 border-gray-200 pt-6 mb-6">
          <label className="block text-sm font-medium text-gray-700 mb-2">Notes</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
            rows={3}
          />
        </div>

        <div className="bg-gradient-to-br from-emerald-50 to-teal-50 p-6 rounded-lg mb-6 border-2 border-emerald-200 shadow-md">
          <div className="flex justify-between text-lg font-semibold text-gray-700">
            <span>Total Items:</span>
            <span className="text-emerald-700">{items.reduce((sum, item) => sum + getTotalQuantity(item), 0)}</span>
          </div>
          <div className="flex justify-between text-lg font-semibold text-gray-700 mt-2">
            <span>Subtotal (Items):</span>
            <span className="text-emerald-700">₹{calculateTotal().toFixed(2)}</span>
          </div>
          {parseFloat(ledgerDiscount) > 0 && (
            <div className="flex justify-between text-base font-semibold text-red-600 mt-2">
              <span>Discount (–):</span>
              <span>– ₹{parseFloat(ledgerDiscount).toFixed(2)}</span>
            </div>
          )}
          {(parseFloat(ledgerDiscount) > 0) && (
            <div className="flex justify-between text-sm font-semibold text-gray-600 mt-1 border-t border-emerald-100 pt-1">
              <span>Taxable Value (Items − Discount):</span>
              <span className="text-emerald-700">₹{taxableValue || '0.00'}</span>
            </div>
          )}
          {parseFloat(ledgerFreight) > 0 && (
            <>
              <div className="flex justify-between text-base font-semibold text-blue-600 mt-2">
                <span>Freight (+):</span>
                <span>+ ₹{parseFloat(ledgerFreight).toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm font-medium text-blue-500 mt-0.5">
                <span>Freight GST ({ledgerFreightGstRate}%):</span>
                <span>+ ₹{((parseFloat(ledgerFreight) || 0) * ledgerFreightGstRate / 100).toFixed(2)}</span>
              </div>
            </>
          )}
          <div className="flex justify-between text-lg font-semibold text-gray-700 mt-2 border-t border-emerald-200 pt-2">
            <span>{isManualGSTOverridden ? 'Manual GST (Override):' : 'Total GST (Calculated):'}</span>
            <span className={isManualGSTOverridden ? 'text-blue-700' : 'text-emerald-700'}>
              ₹{( (manualGST !== '' && !isNaN(parseFloat(manualGST))) ? parseFloat(manualGST) : calculatedGST ).toFixed(2)}
            </span>
          </div>
          {isManualGSTOverridden && (
            <div className="flex justify-between text-xs font-medium text-gray-500 mt-0.5 italic">
              <span>Auto-Calculated was: ₹{calculatedGST.toFixed(2)}</span>
            </div>
          )}
          {(() => {
            const parsedManualGST = parseFloat(manualGST);
            const finalGST = (!isNaN(parsedManualGST) && manualGST !== '') ? parsedManualGST : calculatedGST;
            const exact = calculateTotal() - (parseFloat(ledgerDiscount) || 0) + (parseFloat(ledgerFreight) || 0) + finalGST;
            const rounded = Math.round(exact);
            const roundOff = rounded - exact;
            return (
              <>
                {Math.abs(roundOff) >= 0.01 && (
                  <div className="flex justify-between text-sm font-medium text-gray-500 mt-2">
                    <span>Round Off:</span>
                    <span>{roundOff >= 0 ? '+' : ''}{roundOff.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between text-2xl font-bold text-emerald-700 border-t-2 border-emerald-300 mt-3 pt-3">
                  <span>Grand Total:</span>
                  <span>₹{rounded.toLocaleString('en-IN')}</span>
                </div>
              </>
            );
          })()}
        </div>

        {error && (
          <div className="bg-gradient-to-r from-red-50 to-red-100 border-2 border-red-300 text-red-700 p-4 rounded-lg mb-6">
            {error}
          </div>
        )}

        {success && (
          <div className="bg-gradient-to-r from-green-50 to-green-100 border-2 border-green-300 text-green-700 p-4 rounded-lg mb-6">
            {success}
            {savedPOId && !isVendor && (
              <button
                onClick={handlePrintBarcodes}
                className="ml-4 px-4 py-2 bg-gradient-to-r from-green-600 to-emerald-600 text-white rounded-lg hover:from-green-700 hover:to-emerald-700 inline-flex items-center shadow-md"
              >
                <Printer className="w-4 h-4 mr-2" />
                Print Barcodes
              </button>
            )}
          </div>
        )}

        <div className="flex justify-end gap-4">
          {items.length > 0 && (
            <Button
              onClick={generateBarcodePreview}
              variant="secondary"
              className="px-8 py-3 text-lg font-semibold shadow-lg flex items-center gap-2"
            >
              <Eye className="w-5 h-5" />
              Preview Barcodes
            </Button>
          )}
          <Button
            onClick={() => (editingInvoiceId ? updatePurchaseOrder() : savePurchaseOrder())}
            disabled={loading}
            className="px-8 py-3 text-lg font-semibold shadow-lg flex items-center gap-2"
          >
            <Save className="w-5 h-5" />
            {loading
              ? 'Saving...'
              : editingInvoiceId
                ? 'Update Purchase Order'
                : 'Save Purchase Order'}
          </Button>
        </div>
        </CardContent>
      </Card>

      {camera.cameraOpen && (
        <CameraModal
          videoRef={camera.videoRef}
          onCapture={capturePhoto}
          onClose={closeCamera}
        />
      )}

      {showBarcodePreview && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-6xl w-full max-h-[90vh] overflow-hidden">
            <div className="bg-gradient-to-r from-purple-600 to-indigo-600 p-6 flex justify-between items-center">
              <h3 className="text-2xl font-bold text-white">Barcode Preview</h3>
              <button
                onClick={() => setShowBarcodePreview(false)}
                className="text-white hover:text-gray-200"
              >
                <X className="w-8 h-8" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto max-h-[calc(90vh-100px)]">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-gradient-to-r from-gray-100 to-gray-200">
                      <th className="border-2 border-gray-300 p-3 text-left font-bold">Barcode Image</th>
                      <th className="border-2 border-gray-300 p-3 text-left font-bold">8-Digit Code</th>
                      <th className="border-2 border-gray-300 p-3 text-left font-bold">Structured Barcode</th>
                      <th className="border-2 border-gray-300 p-3 text-left font-bold">Design</th>
                      <th className="border-2 border-gray-300 p-3 text-left font-bold">Details</th>
                      <th className="border-2 border-gray-300 p-3 text-left font-bold">Qty / Print</th>
                      <th className="border-2 border-gray-300 p-3 text-right font-bold">Cost</th>
                      {permissions.can_view_mrp && (
                        <th className="border-2 border-gray-300 p-3 text-right font-bold">MRP</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {barcodePreviewList.map((preview, idx) => {
                      const barcodeImageURL = generateBarcodeDataURL(preview.barcode_structured, {
                        width: 2,
                        height: 50,
                        displayValue: false,
                      });

                      return (
                        <tr key={idx} className="hover:bg-purple-50 transition-colors">
                          <td className="border-2 border-gray-300 p-3">
                            <div className="bg-white p-2 rounded border border-gray-200 flex justify-center items-center min-h-[60px]">
                              {barcodeImageURL ? (
                                <img src={barcodeImageURL} alt="Barcode" className="max-w-full h-auto" />
                              ) : (
                                <span className="text-xs text-red-500">Error</span>
                              )}
                            </div>
                          </td>
                          <td className="border-2 border-gray-300 p-3">
                            <span className="bg-gradient-to-r from-purple-600 to-indigo-600 text-white px-3 py-1 rounded-lg font-bold text-lg">
                              {preview.barcode_8digit}
                            </span>
                          </td>
                          <td className="border-2 border-gray-300 p-3 text-sm font-mono">{preview.barcode_structured}</td>
                          <td className="border-2 border-gray-300 p-3 font-bold">{preview.design_no}</td>
                          <td className="border-2 border-gray-300 p-3 text-sm">
                            <div>{preview.product_group}</div>
                            <div className="text-gray-600">{preview.color} - {preview.size}</div>
                            {preview.order_number && <div className="text-orange-600 font-semibold">Order: {preview.order_number}</div>}
                          </td>
                          <td className="border-2 border-gray-300 p-3 text-center font-bold">
                            {preview.quantity} {preview.quantity !== preview.print_quantity && <span className="text-blue-600">({preview.print_quantity})</span>}
                          </td>
                          <td className="border-2 border-gray-300 p-3 text-right font-semibold">₹{Number(preview.cost || 0).toFixed(2)}</td>
                          {permissions.can_view_mrp && (
                            <td className="border-2 border-gray-300 p-3 text-right font-semibold text-emerald-700">₹{Number(preview.mrp || 0).toFixed(2)}</td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
