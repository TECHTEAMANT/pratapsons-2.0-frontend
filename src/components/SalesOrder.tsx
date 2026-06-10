import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { usePermissions } from '../hooks/usePermissions';
import { salesOrdersApi, rpcApi } from '../lib/api';
import { ShoppingCart, Plus, Save, X, Loader, DollarSign, Trash2, UserPlus, Scan, Upload, Eye, Search, Printer, Ticket, Edit2 } from 'lucide-react';
import { scanBarcode } from '../utils/barcodeScanning';
import SalesOrderPDF from './SalesOrderPDF';
import SalesOrderLetterheadPDF from './SalesOrderLetterheadPDF';
import AdvanceReceiptPrint from './AdvanceReceiptPrint';
import { Label } from './ui/label';
import { Input } from './ui/input';
import SearchableSelect from './ui/searchable-select';

interface Customer {
  id: string;
  mobile: string;
  name: string;
  email: string;
}

interface OrderItem {
  id?: string;
  barcode_8digit: string;
  design_no: string;
  product_description: string;
  quantity: number;
  delivered_quantity: number;
  mrp: number;
  discount_percentage: number;
  gst_percentage: number;
  hsn_code?: string;
  total: number;
}

interface Advance {
  id?: string;
  amount: number;
  payment_mode: string;
  payment_date: string;
  reference_number: string;
  notes: string;
}

interface SalesOrder {
  id: string;
  order_number: string;
  customer_id: string;
  order_date: string;
  expected_delivery_date: string;
  status: string;
  total_amount: number;
  advance_received: number;
  balance_amount: number;
  notes: string;
  attachment_url: string;
  salesman_id?: string;
  salesman?: { name: string, salesman_code: string };
  customer?: Customer;
}

export default function SalesOrder() {
  const { roleName } = usePermissions();
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const hiddenCameraInputRef = useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [showAdvanceForm, setShowAdvanceForm] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<string | null>(null);
  const [showAdvanceReceiptPrint, setShowAdvanceReceiptPrint] = useState(false);
  const [lastAdvanceId, setLastAdvanceId] = useState<string | null>(null);
  const [showStandardPrint, setShowStandardPrint] = useState(false);
  const [showLetterheadPrint, setShowLetterheadPrint] = useState(false);
  const [includeMRPInPrint, setIncludeMRPInPrint] = useState(true);
  const [showQuickCustomer, setShowQuickCustomer] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [existingAdvanceTotal, setExistingAdvanceTotal] = useState(0);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [uploadingAttachment, setUploadingAttachment] = useState(false);

  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [quickCustomer, setQuickCustomer] = useState({
    mobile: '',
    name: '',
    email: '',
  });

  const [formData, setFormData] = useState({
    customer_id: '',
    order_date: new Date().toISOString().split('T')[0],
    expected_delivery_date: '',
    notes: '',
    attachment_url: '',
    salesman_id: '',
    order_number: '',
  });

  const [items, setItems] = useState<OrderItem[]>([
    {
      barcode_8digit: '',
      design_no: '',
      product_description: '',
      quantity: 1,
      delivered_quantity: 0,
      mrp: 0,
      discount_percentage: 0,
      gst_percentage: 5,
      hsn_code: '', // Added hsn_code to initial item state
      total: 0,
    },
  ]);

  const [advanceData, setAdvanceData] = useState<Advance>({
    amount: 0,
    payment_mode: 'Cash',
    payment_date: new Date().toISOString().split('T')[0],
    reference_number: '',
    notes: '',
  });

  const [paymentModes, setPaymentModes] = useState<{ mode: string; amount: number; reference: string }[]>([
    { mode: 'Cash', amount: 0, reference: '' }
  ]);

  // Track raw typed values for 'total' inputs so formatting doesn't interrupt typing
  const [totalInputs, setTotalInputs] = useState<string[]>(['']);

  const [salesmen, setSalesmen] = useState<any[]>([]);
  const [salesmanSearchTerm, setSalesmanSearchTerm] = useState('');
  const [showSalesmanList, setShowSalesmanList] = useState(false);
  const salesmanRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadOrders();
    loadCustomers();
    loadSalesmen();

    const handleClickOutside = (event: MouseEvent) => {
      if (salesmanRef.current && !salesmanRef.current.contains(event.target as Node)) {
        setShowSalesmanList(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const loadOrders = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('sales_orders')
        .select('*, customer:customers(id, mobile, name, email)')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setOrders(data || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadCustomers = async () => {
    try {
      const { data, error } = await supabase
        .from('customers')
        .select('id, mobile, name, email')
        .eq('status', 'active')
        .order('name')
        .limit(5000);

      if (error) throw error;
      console.log('Customer Load Result:', { count: data?.length, firstItem: data?.[0] });
      setCustomers(data || []);
    } catch (err: any) {
      console.error('Error loading customers:', err);
    }
  };

  const loadSalesmen = async () => {
    try {
      const { data, error } = await supabase
        .from('salesmen')
        .select('id, name, salesman_code')
        .eq('status', 'active')
        .order('name');

      if (error) throw error;
      setSalesmen(data || []);
    } catch (err: any) {
      console.error('Error loading salesmen:', err);
    }
  };

  const addPaymentMode = () => {
    setPaymentModes([...paymentModes, { mode: 'Cash', amount: 0, reference: '' }]);
  };

  const removePaymentMode = (index: number) => {
    if (paymentModes.length > 1) {
      setPaymentModes(paymentModes.filter((_, i) => i !== index));
    }
  };

  const updatePaymentMode = (index: number, field: string, value: any) => {
    const newModes = [...paymentModes];
    (newModes[index] as any)[field] = value;
    setPaymentModes(newModes);

    // Sync total advance amount
    if (field === 'amount') {
      const total = newModes.reduce((sum, m) => sum + (Number(m.amount) || 0), 0);
      setAdvanceData(prev => ({ ...prev, amount: total }));
    }
  };

  const createQuickCustomer = async () => {
    if (!quickCustomer.mobile || !quickCustomer.name) {
      setError('Mobile and name are required');
      return;
    }

    if (quickCustomer.mobile.length !== 10) {
      setError('Mobile number must be 10 digits');
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('customers')
        .insert([{
          mobile: quickCustomer.mobile,
          name: quickCustomer.name,
          email: quickCustomer.email || null,
          status: 'active',
        }])
        .select()
        .single();

      if (error) throw error;

      setSuccess('Customer created successfully!');
      setShowQuickCustomer(false);
      setQuickCustomer({ mobile: '', name: '', email: '' });
      await loadCustomers();
      setFormData({ ...formData, customer_id: data.id });
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleBarcodeScanning = async () => {
    if (!barcodeInput.trim()) return;

    setError('');
    try {
      const data = await scanBarcode(barcodeInput.trim());

      if (!data) {
        setError('Barcode not found or item not available');
        return;
      }

      if (data.available_quantity === 0) {
        setError('This item is not available in stock');
        return;
      }

      const productDescription = `${data.design_no} - ${data.product_group_name} - ${data.color_name} - ${data.size_name}`;

      const newItem: OrderItem = {
        barcode_8digit: data.barcode_8digit,
        design_no: data.design_no,
        product_description: productDescription,
        quantity: 1,
        delivered_quantity: 0,
        mrp: data.mrp,
        discount_percentage: 0,
        gst_percentage: 5,
        total: 0,
      };

      newItem.total = calculateItemTotal(newItem);
      setItems([...items, newItem]);
      setBarcodeInput('');
      setSuccess('Item added successfully!');
      setTimeout(() => setSuccess(''), 2000);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleAttachmentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('Only image files are allowed');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('File size must be less than 5MB');
      return;
    }

    setUploadingAttachment(true);
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${Math.random()}.${fileExt}`;
      const filePath = `order-attachments/${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from('attachments')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('attachments')
        .getPublicUrl(filePath);

      setFormData({ ...formData, attachment_url: publicUrl });
      setSuccess('Attachment uploaded successfully!');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setUploadingAttachment(false);
    }
  };

  const openCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      hiddenCameraInputRef.current?.click();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
    } catch (err) {
      console.error('Error accessing camera:', err);
      hiddenCameraInputRef.current?.click();
    }
  };

  const closeCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
      setFormData(prev => ({ ...prev, attachment_url: dataUrl }));
    }
    closeCamera();
  };

  useEffect(() => {
    if (cameraOpen && streamRef.current && videoRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(err => {
        console.error('Video play error:', err);
      });
    }
  }, [cameraOpen]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
      }
    };
  }, []);

  const calculateItemTotal = (item: OrderItem) => {
    const subtotal = item.quantity * item.mrp;
    const discountAmount = (subtotal * item.discount_percentage) / 100;
    const taxableValue = subtotal - discountAmount;
    const gstAmount = (taxableValue * item.gst_percentage) / 100;
    return taxableValue + gstAmount;
  };

  const handleItemChange = (index: number, field: keyof OrderItem, value: any) => {
    const newItems = [...items];
    let processedValue = value;
    if (field === 'quantity' || field === 'mrp' || field === 'discount_percentage' || field === 'gst_percentage' || field === 'delivered_quantity' || field === 'total') {
      processedValue = value === '' ? 0 : parseFloat(value) || 0;
    }
    
    newItems[index] = { ...newItems[index], [field]: processedValue };
    
    // If total was manually changed, reverse calculate MRP
    if (field === 'total') {
      const qty = newItems[index].quantity || 1;
      const disc = newItems[index].discount_percentage || 0;
      const gst = newItems[index].gst_percentage || 0;
      
      // Total = Qty * MRP * (1 - Disc/100) * (1 + GST/100)
      // MRP = Total / [ Qty * (1 - Disc/100) * (1 + GST/100) ]
      const denominator = qty * (1 - disc / 100) * (1 + gst / 100);
      if (denominator !== 0) {
        newItems[index].mrp = Number((processedValue / denominator).toFixed(2));
      }
    } else {
      // Standard forward calculation for other fields
      newItems[index].total = calculateItemTotal(newItems[index]);
    }
    
    setItems(newItems);
  };

  const addItem = () => {
    setItems([
      ...items,
      {
        barcode_8digit: '',
        design_no: '',
        product_description: '',
        quantity: 1,
        delivered_quantity: 0,
        mrp: 0,
        discount_percentage: 0,
        gst_percentage: 5,
        total: 0,
      },
    ]);
    setTotalInputs(prev => [...prev, '']);
  };

  const removeItem = (index: number) => {
    if (items.length > 1) {
      setItems(items.filter((_, i) => i !== index));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.customer_id) {
      setError('Please select a customer');
      return;
    }

    if (items.some(item => !item.product_description || item.quantity <= 0)) {
      setError('Please fill in all item details');
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');

    try {
      const totalAmount = items.reduce((sum, item) => sum + item.total, 0);
      const advanceAmount = paymentModes.reduce((sum, m) => sum + (Number(m.amount) || 0), 0);

      // Find the selected customer object
      const selectedCustomer = customers.find(c => c.id === formData.customer_id);
      if (!selectedCustomer) {
        throw new Error('Selected customer not found.');
      }

      let orderNumber = formData.order_number || undefined;
      if (!orderNumber) {
        try {
          const res = await rpcApi.call('generate_sales_order_number');
          if (res.success && res.data) orderNumber = res.data;
        } catch (e) {
          console.warn('Failed to generate robust order number:', e);
        }
      }

      // Prepare data for backend API
      const orderPayload = {
        order_number: orderNumber,
        customer_id: selectedCustomer.id,
        order_date: formData.order_date,
        expected_delivery_date: formData.expected_delivery_date || null,
        total_amount: totalAmount,
        advance_received: advanceAmount,
        notes: formData.notes || '',
        attachment_url: formData.attachment_url || null, // Add attachment_url to payload
        salesman_id: formData.salesman_id || null,
        items: items.map((item, index) => ({
          sr_no: index + 1,
          barcode_8digit: item.barcode_8digit,
          design_no: item.design_no,
          hsn_code: item.hsn_code,
          product_description: item.product_description,
          quantity: item.quantity,
          mrp: item.mrp,
          discount_percentage: item.discount_percentage,
          gst_percentage: item.gst_percentage,
          total: item.total,
          salesman_id: formData.salesman_id || null,
        })),
        advances: paymentModes
          .filter(m => m.amount > 0)
          .map(m => ({
            amount: m.amount,
            mode: m.mode,
            reference: m.reference,
            notes: formData.notes // Assuming notes for advance can be the same as order notes
          }))
      };

      const res = isEditing && editingOrderId 
        ? await salesOrdersApi.update(editingOrderId, orderPayload)
        : await salesOrdersApi.create(orderPayload);

      if (!res.success) throw new Error(res.message || `Failed to ${isEditing ? 'update' : 'create'} order`);
      
      setSuccess(`Sales Order ${res.data.order_number} ${isEditing ? 'updated' : 'created'} successfully!`);
      resetForm();
      await loadOrders();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleEditOrder = async (order: SalesOrder) => {
    setLoading(true);
    setError('');
    try {
      const res = await salesOrdersApi.findById(order.id);
      if (!res.success) throw new Error(res.message || 'Failed to fetch order details');
      
      const fullOrder = res.data;
      
      setFormData({
        customer_id: fullOrder.customer_id,
        order_date: fullOrder.order_date ? new Date(fullOrder.order_date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
        expected_delivery_date: fullOrder.expected_delivery_date || '',
        notes: fullOrder.notes || '',
        attachment_url: fullOrder.attachment_url || '',
        salesman_id: fullOrder.salesman_id || '',
        order_number: fullOrder.order_number,
      });

      if (fullOrder.items && Array.isArray(fullOrder.items)) {
        setItems(fullOrder.items.map((item: any) => {
          const mrp = Number(item.mrp || 0);
          const qty = Number(item.quantity || 1);
          const gst = Number(item.gst_percentage || 5);
          let disc = Number(item.discount_percentage || 0);
          let total = Number(item.total || 0);

          // MEGA FIX: Infer discount for old orders if disc is 0 but total doesn't matchMRP
          if (disc === 0 && fullOrder.items.length === 1 && fullOrder.total_amount) {
            const expectedWithoutDisc = mrp * qty * (1 + gst / 100);
            const actualTotal = Number(fullOrder.total_amount);
            if (Math.abs(expectedWithoutDisc - actualTotal) > 1) {
              // Difference found! Infer discount.
              // Formula: Disc = 100 * (1 - Total / (MRP * Qty * (1 + GST/100)))
              disc = 100 * (1 - (actualTotal / expectedWithoutDisc));
              disc = Math.round(disc * 100) / 100; // Round to 2 decimals
            }
          }

          const newItem = {
            barcode_8digit: item.barcode_8digit || '',
            design_no: item.design_no || '',
            hsn_code: item.hsn_code || '',
            product_description: item.product_description || '',
            quantity: qty,
            delivered_quantity: Number(item.delivered_quantity || 0),
            mrp: mrp,
            discount_percentage: disc,
            gst_percentage: gst,
            total: total || 0,
          };
          
          // Recalculate total to ensure it matches the possibly inferred discount
          newItem.total = calculateItemTotal(newItem);
          return newItem;
        }));
      }

      const advTotal = (fullOrder.advances || []).reduce((sum: number, adv: any) => sum + Number(adv.amount || 0), 0);
      setExistingAdvanceTotal(advTotal);

      setIsEditing(true);
      setEditingOrderId(fullOrder.id);
      setShowForm(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleAdvancePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    
    const validPaymentModes = paymentModes.filter(m => m.amount > 0);
    if (validPaymentModes.length === 0) {
      setError('Please add at least one payment amount');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const advances = validPaymentModes.map(pm => ({
        amount: pm.amount,
        payment_mode: pm.mode,
        reference_number: pm.reference,
        notes: advanceData.notes
      }));

      const res = await salesOrdersApi.addAdvance(selectedOrder, advances);

      if (res.success) {
        setSuccess('Advance payment recorded successfully');
        const savedAdvances = res.data;
        if (Array.isArray(savedAdvances) && savedAdvances.length > 0) {
          setLastAdvanceId(savedAdvances[0].id);
          setShowAdvanceReceiptPrint(true);
        }
        setShowAdvanceForm(false);
        setAdvanceData({ 
          id: '',
          amount: 0, 
          payment_mode: 'Cash', 
          payment_date: new Date().toISOString().split('T')[0], 
          reference_number: '', 
          notes: '' 
        });
        setPaymentModes([{ mode: 'Cash', amount: 0, reference: '' }]);
        await loadOrders();
      }
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };


  const resetForm = () => {
    setFormData({
      customer_id: '',
      order_date: new Date().toISOString().split('T')[0],
      expected_delivery_date: '',
      notes: '',
      attachment_url: '',
      salesman_id: '',
      order_number: '',
    });
    setSalesmanSearchTerm('');
    setItems([
      {
        barcode_8digit: '',
        design_no: '',
        product_description: '',
        quantity: 1,
        delivered_quantity: 0,
        mrp: 0,
        discount_percentage: 0,
        gst_percentage: 5,
        total: 0,
      },
    ]);
    setPaymentModes([{ mode: 'Cash', amount: 0, reference: '' }]);
    setQuickCustomer({ mobile: '', name: '', email: '' });
    setBarcodeInput('');
    setSelectedOrder(null);
    setError('');
    setSuccess('');
    setIsEditing(false);
    setEditingOrderId(null);
    setExistingAdvanceTotal(0);
    setShowForm(false);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'pending':
        return 'bg-yellow-100 text-yellow-800';
      case 'partial':
        return 'bg-blue-100 text-blue-800';
      case 'completed':
        return 'bg-green-100 text-green-800';
      case 'cancelled':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  return (
    <div className="max-w-7xl mx-auto">
      <div className="bg-white rounded-xl shadow-lg p-8">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center">
            <ShoppingCart className="w-8 h-8 text-blue-600 mr-3" />
            <h2 className="text-3xl font-bold text-gray-800">Sales Orders</h2>
          </div>
          <button
            onClick={() => {
              if (!showForm) {
                resetForm();
                setShowForm(true);
              } else {
                resetForm();
              }
            }}
            className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center"
          >
            {showForm ? <X className="w-5 h-5 mr-2" /> : <Plus className="w-5 h-5 mr-2" />}
            {showForm ? 'Cancel' : 'New Order'}
          </button>
        </div>

        {error && (
          <div className="bg-red-50 text-red-600 p-4 rounded-lg mb-6">
            {error}
          </div>
        )}

        {success && (
          <div className="bg-green-50 text-green-600 p-4 rounded-lg mb-6">
            {success}
          </div>
        )}

        {showQuickCustomer && (
          <div className="bg-blue-50 p-6 rounded-lg mb-6">
            <h3 className="text-lg font-semibold mb-4">Quick Add Customer</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Mobile Number *
                </label>
                <input
                  type="text"
                  value={quickCustomer.mobile}
                  onChange={(e) => setQuickCustomer({ ...quickCustomer, mobile: e.target.value })}
                  placeholder="10-digit mobile"
                  maxLength={10}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Customer Name *
                </label>
                <input
                  type="text"
                  value={quickCustomer.name}
                  onChange={(e) => setQuickCustomer({ ...quickCustomer, name: e.target.value })}
                  placeholder="Enter name"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Email (Optional)
                </label>
                <input
                  type="email"
                  value={quickCustomer.email}
                  onChange={(e) => setQuickCustomer({ ...quickCustomer, email: e.target.value })}
                  placeholder="Enter email"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            <div className="flex justify-end space-x-3">
              <button
                type="button"
                onClick={() => {
                  setShowQuickCustomer(false);
                  setQuickCustomer({ mobile: '', name: '', email: '' });
                }}
                className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={createQuickCustomer}
                disabled={loading}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400"
              >
                {loading ? 'Creating...' : 'Create Customer'}
              </button>
            </div>
          </div>
        )}

        {showForm && (
          <div className="bg-gray-50 p-6 rounded-lg mb-6">
            <h3 className="text-lg font-semibold mb-4">{isEditing ? 'Edit Sales Order' : 'Create New Sales Order'}</h3>
            <form onSubmit={handleSubmit}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Customer *
                  </label>
                  <div className="flex space-x-2">
                    <SearchableSelect
                      options={customers.map(c => ({ id: c.id, name: `${c.name} - ${c.mobile}` }))}
                      value={formData.customer_id}
                      onChange={(value) => setFormData({ ...formData, customer_id: value })}
                      placeholder="Select Customer"
                      emptyMessage="No customers found"
                      className="flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => setShowQuickCustomer(true)}
                      className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center"
                      title="Quick Add Customer"
                    >
                      <UserPlus className="w-5 h-5" />
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Order Date *
                  </label>
                  <input
                    type="date"
                    value={formData.order_date}
                    onChange={(e) => setFormData({ ...formData, order_date: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Order Number (Manual)
                  </label>
                  <input
                    type="text"
                    value={formData.order_number}
                    onChange={(e) => setFormData({ ...formData, order_number: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono font-bold text-blue-600 uppercase"
                    placeholder="Enter Order Number"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Salesman
                  </label>
                  <div className="relative" ref={salesmanRef}>
                    <div className="relative">
                      <input 
                        type="text"
                        placeholder="Search Salesman by name or code..."
                        value={salesmanSearchTerm || (formData.salesman_id ? salesmen.find(s => s.id === formData.salesman_id)?.name?.toUpperCase() : '')}
                        onChange={(e) => {
                          setSalesmanSearchTerm(e.target.value);
                          setShowSalesmanList(true);
                        }}
                        onFocus={() => {
                          if (formData.salesman_id) {
                            setSalesmanSearchTerm('');
                          }
                          setShowSalesmanList(true);
                        }}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm font-medium pr-10"
                      />
                      <Search className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                    </div>
                    
                    {showSalesmanList && (
                      <div className="absolute z-50 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl max-h-60 overflow-y-auto">
                        <div 
                          className="px-4 py-2 hover:bg-gray-100 cursor-pointer text-sm font-medium border-b"
                          onClick={() => {
                            setFormData({ ...formData, salesman_id: '' });
                            setSalesmanSearchTerm('');
                            setShowSalesmanList(false);
                          }}
                        >
                          Select Salesman
                        </div>
                        {salesmen.filter(s => {
                          if (!salesmanSearchTerm) return true;
                          const query = salesmanSearchTerm.toLowerCase();
                          const numericQuery = query.replace(/\D/g, '');
                          const sCode = s.salesman_code ? s.salesman_code.toLowerCase() : '';
                          const sCodeNumeric = s.salesman_code ? s.salesman_code.replace(/\D/g, '') : '';
                          
                          return s.name.toLowerCase().includes(query) || 
                                 sCode.includes(query) ||
                                 (numericQuery && sCodeNumeric.includes(numericQuery));
                        }).map(s => (
                          <div 
                            key={s.id} 
                            className="px-4 py-2 hover:bg-blue-50 cursor-pointer text-sm font-medium border-b last:border-0"
                            onClick={() => {
                              setFormData({ ...formData, salesman_id: s.id });
                              setSalesmanSearchTerm(s.name.toUpperCase());
                              setShowSalesmanList(false);
                            }}
                          >
                            {s.name.toUpperCase()} ({s.salesman_code})
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Expected Delivery Date
                  </label>
                  <input
                    type="date"
                    value={formData.expected_delivery_date}
                    onChange={(e) => setFormData({ ...formData, expected_delivery_date: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Attachment (Image)
                  </label>
                  <div className="flex space-x-2">
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleAttachmentUpload}
                      accept="image/*"
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingAttachment}
                      className="px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 flex items-center disabled:bg-gray-400"
                    >
                      <Upload className="w-5 h-5 mr-2" />
                      {uploadingAttachment ? 'Uploading...' : 'Upload'}
                    </button>
                    <button
                      type="button"
                      onClick={openCamera}
                      disabled={uploadingAttachment}
                      className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 flex items-center shadow-md disabled:bg-gray-400"
                    >
                      <Upload className="w-5 h-5 mr-2" />
                      Take Photo
                    </button>
                    <input
                      ref={hiddenCameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleAttachmentUpload}
                      className="hidden"
                      disabled={uploadingAttachment}
                    />
                    {formData.attachment_url && (
                      <a
                        href={formData.attachment_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center"
                      >
                        <Eye className="w-5 h-5 mr-2" />
                        View
                      </a>
                    )}
                  </div>
                </div>
              </div>

              <div className="mb-6">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Order Notes
                </label>
                <textarea
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="Enter order notes, special instructions, terms, etc."
                  rows={4}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="mb-6">
                <div className="flex items-center justify-between mb-4">
                  <h4 className="text-md font-semibold text-gray-700">Order Items</h4>
                  <div className="flex space-x-2">
                    <div className="flex items-center space-x-2">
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
                        placeholder="Scan/Enter Barcode"
                        className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                      <button
                        type="button"
                        onClick={handleBarcodeScanning}
                        className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 flex items-center"
                      >
                        <Scan className="w-4 h-4 mr-1" />
                        Scan
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={addItem}
                      className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center text-sm"
                    >
                      <Plus className="w-4 h-4 mr-1" />
                      Add Item
                    </button>
                  </div>
                </div>

                <div className="mt-8 mb-6 p-4 bg-blue-50/50 border-2 border-blue-100 rounded-lg">
                  <div className="flex items-center justify-between mb-3">
                    <Label className="text-blue-800 font-bold flex items-center uppercase text-sm">
                      <DollarSign className="w-4 h-4 mr-1" />
                      Initial Advance Payment
                    </Label>
                    <button
                      type="button"
                      onClick={addPaymentMode}
                      className="text-xs bg-blue-600 text-white px-3 py-1 rounded-full hover:bg-blue-700 flex items-center"
                    >
                      <Plus className="w-3 h-3 mr-1" />
                      Add Mode
                    </button>
                  </div>

                  <div className="space-y-3">
                    {paymentModes.map((row, index) => (
                      <div key={index} className="flex flex-wrap md:flex-nowrap items-end gap-3 bg-white p-3 rounded-lg border border-blue-100 shadow-sm">
                        <div className="flex-1 min-w-[120px]">
                          <Label className="text-[10px] uppercase text-gray-500 mb-1 block">Mode</Label>
                          <select
                            value={row.mode}
                            onChange={(e) => updatePaymentMode(index, 'mode', e.target.value)}
                            className="w-full h-9 text-sm border-gray-300 rounded-md focus:ring-blue-500"
                          >
                            <option value="Cash">Cash</option>
                            <option value="Card">Card</option>
                            <option value="UPI">UPI</option>
                            <option value="Bank Transfer">Bank Transfer</option>
                          </select>
                        </div>
                        <div className="w-32">
                          <Label className="text-[10px] uppercase text-gray-500 mb-1 block">Amount</Label>
                          <Input
                            type="number"
                            value={row.amount === 0 ? '' : row.amount}
                            onChange={(e) => updatePaymentMode(index, 'amount', e.target.value === '' ? 0 : parseFloat(e.target.value) || 0)}
                            className="h-9 text-sm font-bold text-blue-700"
                            placeholder="0.00"
                          />
                        </div>
                        <div className="flex-1 min-w-[150px]">
                          <Label className="text-[10px] uppercase text-gray-500 mb-1 block">Reference</Label>
                          <Input
                            type="text"
                            value={row.reference}
                            onChange={(e) => updatePaymentMode(index, 'reference', e.target.value)}
                            className="h-9 text-sm"
                            placeholder="Ref #, Bank name etc."
                          />
                        </div>
                        {paymentModes.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removePaymentMode(index)}
                            className="p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors mb-0.5"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex justify-end">
                    <span className="text-sm font-bold text-blue-800">Total Advance Collected: ₹{paymentModes.reduce((sum, m) => sum + (Number(m.amount) || 0), 0).toFixed(2)}</span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border border-gray-300">
                    <thead className="bg-gray-100">
                      <tr>
                        <th className="p-2 text-left text-xs">Barcode</th>
                        <th className="p-2 text-left text-xs">Design No</th>
                        <th className="p-2 text-left text-xs">HSN</th>
                        <th className="p-2 text-left text-xs">Description *</th>
                        <th className="p-2 text-left text-xs">Qty *</th>
                        <th className="p-2 text-left text-xs">Price *</th>
                        <th className="p-2 text-left text-xs">Disc %</th>
                        <th className="p-2 text-left text-xs">GST %</th>
                        <th className="p-2 text-left text-xs">Total</th>
                        <th className="p-2 text-left text-xs">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item, index) => (
                        <tr key={index} className="border-t">
                          <td className="p-2">
                            <input
                              type="text"
                              value={item.barcode_8digit}
                              onChange={(e) => handleItemChange(index, 'barcode_8digit', e.target.value)}
                              className="w-full px-2 py-1 border rounded text-sm"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={item.design_no}
                              onChange={(e) => handleItemChange(index, 'design_no', e.target.value)}
                              className="w-full px-2 py-1 border rounded text-sm"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={item.hsn_code || ''}
                              onChange={(e) => handleItemChange(index, 'hsn_code', e.target.value)}
                              className="w-full px-2 py-1 border rounded text-sm bg-gray-50"
                              placeholder="HSN"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={item.product_description}
                              onChange={(e) => handleItemChange(index, 'product_description', e.target.value)}
                              className="w-full px-2 py-1 border rounded text-sm"
                              required
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              value={item.quantity === 0 ? '' : item.quantity}
                              onChange={(e) => handleItemChange(index, 'quantity', e.target.value)}
                              className="w-20 px-2 py-1 border rounded text-sm"
                              min="1"
                              required
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              value={item.mrp === 0 ? '' : item.mrp}
                              onChange={(e) => handleItemChange(index, 'mrp', e.target.value)}
                              className="w-24 px-2 py-1 border rounded text-sm"
                              step="0.01"
                              required
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              value={item.discount_percentage === 0 ? '0' : item.discount_percentage}
                              onChange={(e) => handleItemChange(index, 'discount_percentage', e.target.value)}
                              className="w-16 px-2 py-1 border rounded text-sm"
                              step="0.01"
                            />
                          </td>
                          <td className="p-2">
                            <select
                              value={item.gst_percentage}
                              onChange={(e) => handleItemChange(index, 'gst_percentage', parseFloat(e.target.value))}
                              className="w-16 px-2 py-1 border rounded text-sm"
                            >
                              <option value="5">5%</option>
                              <option value="12">12%</option>
                              <option value="18">18%</option>
                            </select>
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={totalInputs[index] !== undefined ? totalInputs[index] : (item.total === 0 ? '' : item.total.toFixed(2))}
                              onChange={(e) => {
                                // Update raw string while typing - don't parse yet
                                const newInputs = [...totalInputs];
                                newInputs[index] = e.target.value;
                                setTotalInputs(newInputs);
                              }}
                              onBlur={(e) => {
                                // Only parse and commit when user leaves the field
                                const parsed = parseFloat(e.target.value) || 0;
                                handleItemChange(index, 'total', parsed);
                                // Show formatted value after commit
                                const newInputs = [...totalInputs];
                                newInputs[index] = parsed === 0 ? '' : parsed.toFixed(2);
                                setTotalInputs(newInputs);
                              }}
                              onFocus={(e) => {
                                // Show raw number on focus so user can edit freely
                                const newInputs = [...totalInputs];
                                newInputs[index] = item.total === 0 ? '' : String(item.total);
                                setTotalInputs(newInputs);
                                e.target.select();
                              }}
                              className="w-24 px-2 py-1 border rounded text-sm font-bold text-blue-700 bg-blue-50"
                            />
                          </td>
                          <td className="p-2">
                            <button
                              type="button"
                              onClick={() => removeItem(index)}
                              className="text-red-600 hover:text-red-800"
                              disabled={items.length === 1}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-6 p-4 bg-gray-50 rounded-lg border border-gray-200">
                  <div className="space-y-2">
                    <div className="flex justify-between text-sm text-gray-600">
                      <span>Item Subtotal:</span>
                      <span>₹{items.reduce((sum, item) => sum + Number(item.total), 0).toFixed(2)}</span>
                    </div>
                    {isEditing && existingAdvanceTotal > 0 && (
                      <div className="flex justify-between text-sm text-blue-600">
                        <span>Previously Paid Advance:</span>
                        <span>-₹{existingAdvanceTotal.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm text-green-600">
                      <span>{isEditing ? 'New Added Advance:' : 'Initial Advance:'}</span>
                      <span>-₹{paymentModes.reduce((sum, m) => sum + (Number(m.amount) || 0), 0).toFixed(2)}</span>
                    </div>
                    <div className="border-t border-gray-300 pt-2 flex justify-between">
                      <span className="text-lg font-bold text-gray-800">Net Balance Payable:</span>
                      <span className="text-lg font-bold text-blue-700">
                        ₹{(items.reduce((sum, item) => sum + Number(item.total), 0) - existingAdvanceTotal - paymentModes.reduce((sum, m) => sum + (Number(m.amount) || 0), 0)).toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 flex items-center"
                >
                  {loading ? (
                    <>
                      <Loader className="w-5 h-5 mr-2 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    <>
                      <Save className="w-5 h-5 mr-2" />
                      Create Order
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        )}

        {showAdvanceForm && selectedOrder && (
          <div className="bg-gray-50 p-6 rounded-lg mb-6">
            <h3 className="text-lg font-semibold mb-4">Record Advance Payment</h3>
            <form onSubmit={handleAdvancePayment}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Payment Date
                  </label>
                  <input
                    type="date"
                    value={advanceData.payment_date}
                    onChange={(e) => setAdvanceData({ ...advanceData, payment_date: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Overall Notes
                  </label>
                  <input
                    type="text"
                    value={advanceData.notes}
                    onChange={(e) => setAdvanceData({ ...advanceData, notes: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    placeholder="General remarks"
                  />
                </div>
              </div>

              <div className="mb-6 p-4 bg-white border border-gray-200 rounded-lg">
                <div className="flex items-center justify-between mb-4">
                  <h4 className="text-sm font-bold text-gray-700 uppercase">Payment Breakdown</h4>
                  <button
                    type="button"
                    onClick={addPaymentMode}
                    className="text-xs bg-blue-50 text-blue-600 px-3 py-1 rounded-full border border-blue-200 hover:bg-blue-100 flex items-center"
                  >
                    <Plus className="w-3 h-3 mr-1" />
                    Add Mode
                  </button>
                </div>

                <div className="space-y-4">
                  {paymentModes.map((row, index) => (
                    <div key={index} className="flex flex-wrap md:flex-nowrap items-end gap-3 pb-4 border-b border-gray-100 last:border-0">
                      <div className="flex-1 min-w-[120px]">
                        <label className="text-[10px] font-bold text-gray-500 uppercase mb-1 block">Mode</label>
                        <select
                          value={row.mode}
                          onChange={(e) => updatePaymentMode(index, 'mode', e.target.value)}
                          className="w-full h-9 text-sm border-gray-300 rounded-md focus:ring-blue-500"
                        >
                          <option value="Cash">Cash</option>
                          <option value="Card">Card</option>
                          <option value="UPI">UPI</option>
                          <option value="Bank Transfer">Bank Transfer</option>
                        </select>
                      </div>
                      <div className="w-32">
                        <label className="text-[10px] font-bold text-gray-500 uppercase mb-1 block">Amount</label>
                        <input
                          type="number"
                          value={row.amount || ''}
                          onChange={(e) => updatePaymentMode(index, 'amount', parseFloat(e.target.value) || 0)}
                          className="w-full h-9 text-sm border-gray-300 rounded-md focus:ring-blue-500 font-bold"
                          placeholder="0.00"
                        />
                      </div>
                      <div className="flex-1 min-w-[150px]">
                        <label className="text-[10px] font-bold text-gray-500 uppercase mb-1 block">Reference</label>
                        <input
                          type="text"
                          value={row.reference}
                          onChange={(e) => updatePaymentMode(index, 'reference', e.target.value)}
                          className="w-full h-9 text-sm border-gray-300 rounded-md focus:ring-blue-500"
                          placeholder="Transaction ID / Ref"
                        />
                      </div>
                      {paymentModes.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removePaymentMode(index)}
                          className="p-2 text-red-500 hover:bg-red-50 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="mt-4 pt-4 border-t border-gray-200 flex justify-between items-center">
                  <span className="text-sm font-semibold text-gray-600">Total Advance:</span>
                  <span className="text-lg font-bold text-gray-900">₹{advanceData.amount.toFixed(2)}</span>
                </div>
              </div>
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Notes
                </label>
                <textarea
                  value={advanceData.notes}
                  onChange={(e) => setAdvanceData({ ...advanceData, notes: e.target.value })}
                  rows={3}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowAdvanceForm(false);
                    setSelectedOrder(null);
                  }}
                  className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:bg-gray-400 flex items-center"
                >
                  {loading ? (
                    <>
                      <Loader className="w-5 h-5 mr-2 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="w-5 h-5 mr-2" />
                      Record Advance
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        )}

        <div className="mt-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-xl font-semibold text-gray-800">Recent Orders</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-gray-100">
                  <th className="p-4 text-left text-sm font-semibold text-gray-700">Order #</th>
                  <th className="p-4 text-left text-sm font-semibold text-gray-700">Date</th>
                  <th className="p-4 text-left text-sm font-semibold text-gray-700">Customer</th>
                  <th className="p-4 text-left text-sm font-semibold text-gray-700">Subtotal</th>
                  <th className="p-4 text-left text-sm font-semibold text-gray-700">Advance</th>
                  <th className="p-4 text-left text-sm font-semibold text-gray-700">Total (Balance)</th>
                  <th className="p-4 text-left text-sm font-semibold text-gray-700">Status</th>
                  <th className="p-4 text-left text-sm font-semibold text-gray-700">Actions</th>
                </tr>
              </thead>
              <tbody>
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-gray-500">
                      No sales orders found. Click "New Order" to create one.
                    </td>
                  </tr>
                ) : (
                  orders.map((order) => (
                    <tr key={order.id} className="border-b hover:bg-gray-50">
                      <td className="p-4 text-sm font-semibold text-blue-600">
                        {order.order_number}
                      </td>
                      <td className="p-4 text-sm text-gray-700">
                        {new Date(order.order_date).toLocaleDateString()}
                      </td>
                      <td className="p-4 text-sm text-gray-700">
                        {order.customer?.name || 'N/A'}
                        <div className="text-xs text-gray-500">{order.customer?.mobile}</div>
                      </td>
                      <td className="p-4 text-sm font-semibold text-gray-700">
                        ₹{Number(order.total_amount || 0).toFixed(2)}
                      </td>
                      <td className="p-4 text-sm text-green-700">
                        ₹{Number(order.advance_received || 0).toFixed(2)}
                      </td>
                      <td className="p-4 text-sm text-orange-700">
                        ₹{Number(order.balance_amount || 0).toFixed(2)}
                      </td>
                      <td className="p-4">
                        <span className={`px-3 py-1 rounded-full text-xs font-semibold ${getStatusColor(order.status)}`}>
                          {order.status}
                        </span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center space-x-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedOrder(order.id);
                              setIncludeMRPInPrint(true);
                              setShowLetterheadPrint(true);
                            }}
                            className="p-2 rounded-full bg-indigo-50 text-indigo-600 hover:bg-indigo-100"
                            title="Print Letterhead with MRP"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          
                          {(roleName === 'Admin' || roleName === 'Sub-Admin' || roleName === 'Sub Admin') && (
                            <button
                              type="button"
                              onClick={() => handleEditOrder(order)}
                              className="p-2 rounded-full bg-amber-50 text-amber-600 hover:bg-amber-100"
                              title="Edit Order"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setSelectedOrder(order.id);
                              setShowAdvanceForm(true);
                            }}
                            className="p-2 rounded-full bg-green-50 text-green-600 hover:bg-green-100"
                            title="Record Advance"
                          >
                            <DollarSign className="w-4 h-4" />
                          </button>

                          {Number(order.advance_received || 0) > 0 && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const { data: advances } = await supabase
                                    .from('sales_order_advances')
                                    .select('id')
                                    .eq('order_id', order.id)
                                    .order('created_at', { ascending: false })
                                    .limit(1);
                                  
                                  if (advances && advances.length > 0) {
                                    setLastAdvanceId(advances[0].id);
                                    setShowAdvanceReceiptPrint(true);
                                  } else {
                                    alert('No advance records found for this order.');
                                  }
                                } catch (err) {
                                  console.error('Error fetching advance ID:', err);
                                }
                              }}
                              className="p-2 rounded-full bg-orange-50 text-orange-600 hover:bg-orange-100"
                              title="Print Last Advance Receipt"
                            >
                              <Ticket className="w-4 h-4" />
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
        </div>
      </div>
      {cameraOpen && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center">
          <div className="bg-white rounded-lg p-4 w-[92vw] max-w-md">
            <div className="aspect-video bg-black rounded overflow-hidden">
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
            </div>
            <div className="mt-3 flex gap-3 justify-center">
              <button
                type="button"
                onClick={capturePhoto}
                className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
              >
                Capture
              </button>
              <button
                type="button"
                onClick={closeCamera}
                className="px-4 py-2 bg-gray-200 rounded-lg hover:bg-gray-300"
              >
                Cancel
              </button>
            </div>
            {cameraError && (
              <div className="text-red-600 text-sm mt-2 text-center">
                {cameraError}
              </div>
            )}
          </div>
        </div>
      )}
      
      {showStandardPrint && selectedOrder && (
        <SalesOrderPDF
          orderId={selectedOrder}
          includeMRP={includeMRPInPrint}
          onClose={() => {
            setShowStandardPrint(false);
            setSelectedOrder(null);
          }}
        />
      )}

      {showLetterheadPrint && selectedOrder && (
        <SalesOrderLetterheadPDF
          orderId={selectedOrder}
          includeMRP={includeMRPInPrint}
          onClose={() => {
            setShowLetterheadPrint(false);
            setSelectedOrder(null);
          }}
        />
      )}

      {showAdvanceReceiptPrint && lastAdvanceId && (
        <AdvanceReceiptPrint
          advanceId={lastAdvanceId}
          onClose={() => {
            setShowAdvanceReceiptPrint(false);
            setLastAdvanceId(null);
          }}
        />
      )}
    </div>
  );
}
