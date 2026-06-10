import { useState, useRef, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { customersApi, bookingsApi, discountsApi, vouchersApi, creditCouponsApi } from '../lib/api';
import { useCreateInvoice, useUpdateInvoice, useInvoice } from '../hooks/useSalesHooks';
import { useCustomerByMobile } from '../hooks/useCustomerHooks';
import { calculateReverseGST, GSTType } from '../utils/gst';
import { scanBarcode, getAvailableBarcodes } from '../utils/barcodeScanning';
import { calculateGSTBreakdown, GSTTransactionType } from '../utils/gstBreakdown';
import { Scan, Trash2, Save, Search, X, Eye, Ticket, CheckCircle, Plus, DollarSign } from 'lucide-react';
import SalesInvoiceLetterheadPDF from './SalesInvoiceLetterheadPDF';
import LoyaltyCardPrint from './LoyaltyCardPrint';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Card, CardHeader, CardTitle, CardContent } from './ui/card';
import SearchableSelect from './ui/searchable-select';
import { useAuth } from '../contexts/AuthContext';

interface BillingItem {
  tempId: string;
  barcode_8digit: string;
  product_description: string;
  design_no: string;
  mrp: number;
  discount: number;
  discount_percent: number;
  gst_logic: GSTType;
  order_number: string | null;
  delivered: boolean;
  hsn_code: string | null;
  booking_id: string | null;
  booking_number: string | null;
  booking_item_id: string | null;
  salesman_id: string | null;
  quantity: number;
  max_quantity: number;
  on_approval: boolean;
}

interface BillingProps {
  editInvoiceId?: string | null;
  onEditComplete?: () => void;
}

export default function Billing({ editInvoiceId, onEditComplete }: BillingProps) {
  const { user } = useAuth();
  const { data: qInvoiceData, isLoading: isLoadingInvoice } = useInvoice(editInvoiceId || null);
  
  const [customerMobile, setCustomerMobile] = useState('');
  const { data: qCustomerData, isLoading: isLoadingCustomer, isFetching: isFetchingCustomer } = useCustomerByMobile(customerMobile);
  
  const createInvoiceMutation = useCreateInvoice();
  const updateInvoiceMutation = useUpdateInvoice();

  const [items, setItems] = useState<BillingItem[]>([]);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [cardNo, setCardNo] = useState('');
  const [paymentModes, setPaymentModes] = useState<{ mode: string; amount: number; reference: string }[]>([
    { mode: 'Cash', amount: 0, reference: '' }
  ]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showManualSelect, setShowManualSelect] = useState(false);
  const [availableItems, setAvailableItems] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchTimeout, setSearchTimeout] = useState<NodeJS.Timeout | null>(null);
  const [showCustomerPrompt, setShowCustomerPrompt] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerEmail, setNewCustomerEmail] = useState('');
  const [newCustomerBirthday, setNewCustomerBirthday] = useState('');
  const [newCustomerAnniversary, setNewCustomerAnniversary] = useState('');
  const [newCustomerAddress, setNewCustomerAddress] = useState('');
  const [createdCardCustomer, setCreatedCardCustomer] = useState<any>(null);
  const [amountPaid, setAmountPaid] = useState<string>('');
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [gstType, setGstType] = useState<GSTTransactionType>('CGST_SGST');
  const [showInvoicePDF, setShowInvoicePDF] = useState(false);
  const [lastGeneratedInvoiceId, setLastGeneratedInvoiceId] = useState<string | null>(null);
  const [showCustomerSearch, setShowCustomerSearch] = useState(false);
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');
  const [customerSearchResults, setCustomerSearchResults] = useState<any[]>([]);
  const [isSearchingCustomers, setIsSearchingCustomers] = useState(false);
  const [discountMasters, setDiscountMasters] = useState<any[]>([]);
  const [voucherCode, setVoucherCode] = useState('');
  const [appliedVoucher, setAppliedVoucher] = useState<any>(null);
  const [isValidatingVoucher, setIsValidatingVoucher] = useState(false);
  const [panNo, setPanNo] = useState('');
  const [aadharNo, setAadharNo] = useState('');
  const [salesmen, setSalesmen] = useState<any[]>([]);
  const [selectedSalesmanId, setSelectedSalesmanId] = useState('');
  const [loyaltyConfig, setLoyaltyConfig] = useState<any>(null);
  const [customerLoyaltyBalance, setCustomerLoyaltyBalance] = useState(0);
  const [todayPurchaseTotal, setTodayPurchaseTotal] = useState(0);
  const [redemptionPoints, setRedemptionPoints] = useState<string | number>('');
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<any>(null);
  const [isValidatingCoupon, setIsValidatingCoupon] = useState(false);
  const [gstin, setGstin] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().split('T')[0]);
  const [specialDiscount, setSpecialDiscount] = useState<number | string>('');
  const [allBookings, setAllBookings] = useState<any[]>([]);
  const [selectedBookingNo, setSelectedBookingNo] = useState('');
  const [floors, setFloors] = useState<{ id: string, name: string }[]>([]);
  const [selectedFloorId, setSelectedFloorId] = useState('');
  const [walletData, setWalletData] = useState<any>(null);
  const [isLoadingWallet, setIsLoadingWallet] = useState(false);

  const barcodeInputRef = useRef<HTMLInputElement>(null);

  const [additionalCharges, setAdditionalCharges] = useState({
    amount: 0,
    gstRate: 18,
    gstAmount: 0,
    total: 0
  });

  const handleAdditionalChargesChange = (field: string, value: string) => {
    const numVal = parseFloat(value) || 0;
    setAdditionalCharges(prev => {
      const newCharges = { ...prev };
      
      if (field === 'gstRate') {
        newCharges.gstRate = numVal;
        // Re-calculate GST based on current amount
        newCharges.gstAmount = (newCharges.amount * newCharges.gstRate) / 100;
        newCharges.total = newCharges.amount + newCharges.gstAmount;
      } else if (field === 'amount') {
        newCharges.amount = numVal;
        newCharges.gstAmount = (newCharges.amount * newCharges.gstRate) / 100;
        newCharges.total = newCharges.amount + newCharges.gstAmount;
      } else if (field === 'total') {
        newCharges.total = numVal;
        // Reverse calculate: Total / (1 + Rate/100) = Base
        newCharges.amount = newCharges.total / (1 + newCharges.gstRate / 100);
        newCharges.gstAmount = newCharges.total - newCharges.amount;
      }
      
      // Force 2 decimal precision to prevent floating point drift
      newCharges.amount = Math.round(newCharges.amount * 100) / 100;
      newCharges.gstAmount = Math.round(newCharges.gstAmount * 100) / 100;
      newCharges.total = Math.round(newCharges.total * 100) / 100;
      
      return newCharges;
    });
  };

  const loadSalesmen = async () => {
    try {
      const { data } = await supabase
        .from('salesmen')
        .select('*')
        .eq('active', true)
        .order('name');
      setSalesmen(data || []);
    } catch (err) {
      console.error('Error loading salesmen:', err);
    }
  };

  const loadFloors = async () => {
    try {
      const { data } = await supabase
        .from('floors')
        .select('id, name')
        .eq('active', true)
        .order('name');
      setFloors(data || []);
    } catch (err) {
      console.error('Error loading floors:', err);
    }
  };
  
  const loadAllBookings = async () => {
    try {
      const res = await bookingsApi.findAll({ status: 'booked' });
      if (res.success && Array.isArray(res.data)) {
        setAllBookings(res.data);
      }
    } catch (err) {
      console.error('Error loading bookings:', err);
    }
  };

  useEffect(() => {
    loadDiscountMasters();
    loadSalesmen();
    loadFloors();
    loadLoyaltyConfig();
    loadAllBookings();
  }, []);

  useEffect(() => {
    if (qInvoiceData) {
      const inv = qInvoiceData as any;
      setCustomerMobile(inv.customer_mobile || '');
      setCustomerName(inv.customer_name || '');
      setGstType(inv.gst_type === 'IGST' ? 'IGST' : 'CGST_SGST');
      setPanNo(inv.pan_no || '');
      setAadharNo(inv.aadhar_no || '');
      setGstin(inv.customer_gstin || '');
      setSelectedSalesmanId(inv.salesman_id || '');
      setInvoiceDate(inv.invoice_date ? new Date(inv.invoice_date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]);
      
      // Map items
      const mappedItems: BillingItem[] = (inv.items || []).map((item: any) => {
        const itemMrp = Number(item.mrp) || 0;
        const itemStoredDiscount = Number(item.discount) || 0;
        const totalInvMrp = Number(inv.total_mrp) || 0;
        const specialDisc = Number(inv.special_discount) || 0;
        const loyaltyDisc = Number(inv.loyalty_redemption_amount) || 0;
        const voucherDisc = Number(inv.voucher_discount) || 0;

        let baseDiscount = itemStoredDiscount;
        if (totalInvMrp > 0) {
          // Subtract ALL distributed header discounts (Special + Loyalty + Voucher) 
          // to get back to the true item-level discount
          const headerShare = (itemMrp / totalInvMrp) * (specialDisc + loyaltyDisc + voucherDisc);
          baseDiscount = Math.max(0, itemStoredDiscount - headerShare);
        }

        let finalGstLogic = (item.gst_logic || (item.gst_percentage === 18 ? 'AUTO_5_18' : 'FLAT_5')) as GSTType;
        const itemName = String(item.product_description || item.design_no || '').toLowerCase();
        // Fallback for textiles (Sarees, Suits etc) which are purely 5% GST
        if (['saree', 'suit pc', 'suit piece', 'unstitched', 'fabric'].some(kw => itemName.includes(kw))) {
          finalGstLogic = 'FLAT_5';
        }

        return {
          tempId: `${item.id || item.barcode_8digit}-${Math.random().toString(36).substr(2, 9)}`,
          barcode_8digit: item.barcode_8digit,
          product_description: item.product_description,
          design_no: item.design_no,
          mrp: itemMrp,
          discount: baseDiscount,
          discount_percent: itemMrp > 0 ? (baseDiscount / itemMrp) * 100 : 0,
          gst_logic: finalGstLogic,
          quantity: Number(item.quantity),
          max_quantity: 9999,
          delivered: item.delivered,
          on_approval: item.on_approval || false,
          hsn_code: item.hsn_code,
          salesman_id: item.salesman_id,
          booking_id: null,
          booking_number: null,
          booking_item_id: null,
          order_number: null,
        };
      });
      setItems(mappedItems);
      
        let modes = inv.payment_details || [];
        
        // Auto-repair: If invoice has a coupon but it's missing from breakdown, inject it
        // Note: Field in DB is credit_coupon_no, not coupon_no
        const couponNo = inv.credit_coupon_no || inv.coupon_no;
        if (couponNo && !modes.some((m: any) => m.mode === 'Credit Coupon')) {
          modes = [...modes, {
            mode: 'Credit Coupon',
            amount: Number(inv.coupon_amount || 0),
            reference: couponNo
          }];
        }
        
        if (modes.length > 0) {
          setPaymentModes(modes);
        } else if (inv.amount_paid > 0) {
          setPaymentModes([{ mode: inv.payment_mode || 'Cash', amount: Number(inv.amount_paid), reference: '' }]);
        } else {
          setPaymentModes([{ mode: 'Cash', amount: 0, reference: '' }]);
        }

      setAmountPaid(inv.amount_paid?.toString() || '');

      // Reconstruct Additional Charges from explicit database columns
      setAdditionalCharges({
        amount: Number(inv.additional_charges_base || 0),
        gstRate: Number(inv.additional_charges_gst_rate || 5),
        gstAmount: Number(inv.additional_charges_gst || 0),
        total: Number(inv.additional_charges_total || 0)
      });

      // Handle loyalty redemption
      if (inv.loyalty_points_redeemed > 0) {
        setRedemptionPoints(inv.loyalty_points_redeemed);
      }

      // Handle special discount
      if (inv.special_discount > 0) {
        setSpecialDiscount(inv.special_discount);
      }

      // Handle Voucher
      if (inv.voucher_code || inv.voucher_id) {
        if (inv.voucher_code) setVoucherCode(inv.voucher_code);
        
        // Try to fetch voucher details robustly
        const fetchMethod = inv.voucher_code 
          ? vouchersApi.getDetails(inv.voucher_code)
          : vouchersApi.findAll({ id: inv.voucher_id }).then(res => ({
              ...res,
              data: res.data?.[0]
            }));

        fetchMethod.then(res => {
          if (res.success && res.data) {
            setAppliedVoucher(res.data);
          } else if (Number(inv.voucher_discount) > 0) {
            // Fallback: Create a placeholder appliedVoucher if fetch fails but discount exists
            setAppliedVoucher({
              id: inv.voucher_id,
              voucher_code: inv.voucher_code || 'APPLIED',
              discount_master: {
                discount_name: 'Applied Voucher',
                discount_type: 'flat',
                discount_value: Number(inv.voucher_discount),
                is_active: true
              }
            });
          }
        }).catch(() => {
          if (Number(inv.voucher_discount) > 0) {
            setAppliedVoucher({
              id: inv.voucher_id,
              voucher_code: inv.voucher_code || 'APPLIED',
              discount_master: {
                discount_name: 'Applied Voucher',
                discount_type: 'flat',
                discount_value: Number(inv.voucher_discount),
                is_active: true
              }
            });
          }
        });
      }

      // Handle Coupon
      if (inv.coupon_no) {
        setCouponCode(inv.coupon_no);
        creditCouponsApi.getDetails(inv.coupon_no).then(res => {
          if (res.success && res.data) {
            setAppliedCoupon(res.data);
          } else if (Number(inv.coupon_amount) > 0) {
            // Fallback for coupons
            setAppliedCoupon({
              coupon_no: inv.coupon_no,
              amount: Number(inv.coupon_amount),
              status: 'redeemed'
            });
          }
        }).catch(() => {
          if (Number(inv.coupon_amount) > 0) {
            setAppliedCoupon({
              coupon_no: inv.coupon_no,
              amount: Number(inv.coupon_amount),
              status: 'redeemed'
            });
          }
        });
      }
    }
  }, [qInvoiceData]);

  useEffect(() => {
    if (user?.mapped_floor && !selectedFloorId && floors.length > 0) {
      setSelectedFloorId(user.mapped_floor);
    }
  }, [user, floors]);



  const checkByCard = async (val: string) => {
    setCardNo(val);
    if (!val.toUpperCase().startsWith('PSH') || val.length < 12) return;
    try {
      const res = await customersApi.findByCard(val.toUpperCase());
      if (res.success && res.data) {
        const customer = res.data as any;
        setCustomerMobile(customer.mobile);
        setCustomerName(customer.name);
        setGstin(customer.gstin || '');
        setCustomerLoyaltyBalance(Number(customer.loyalty_points_balance) || 0);
        fetchTodayPurchaseTotal(customer.mobile);
        setError('');
      } else {
        setError('No customer found for this card number.');
      }
    } catch {
      // swallow 404
    }
  };
  
  const loadDiscountMasters = async () => {
    try {
      const res = await discountsApi.findAll();
      if (res.success && Array.isArray(res.data)) {
        // Only take active discounts and sort by priority
        const activeDiscounts = res.data
          .filter((d: any) => d.is_active && d.active !== false)
          .sort((a: any, b: any) => (b.priority || 0) - (a.priority || 0));
        setDiscountMasters(activeDiscounts);
      }
    } catch (err) {
      console.error('Error loading discount masters:', err);
    }
  };

  const loadLoyaltyConfig = async () => {
    try {
      const { data } = await supabase
        .from('loyalty_config')
        .select('*')
        .eq('active', true)
        .maybeSingle();
      setLoyaltyConfig(data);
    } catch (err) {
      console.error('Error loading loyalty config:', err);
    }
  };

  const loadAvailableItems = async (query?: string) => {
    try {
      setIsSearching(true);
      const items = await getAvailableBarcodes({ 
        search: query,
        limit: 50 // Keep payload small
      });
      setAvailableItems(items);
    } catch (err: any) {
      console.error('Error loading available items:', err);
    } finally {
      setIsSearching(false);
    }
  };
  
  useEffect(() => {
    if (showManualSelect && availableItems.length === 0 && searchQuery.length < 1) {
      loadAvailableItems();
    }
  }, [showManualSelect]);


  useEffect(() => {
    if (customerMobile.length === 9 || customerMobile.length === 10) {
      if (qCustomerData) {
        setCustomerName(qCustomerData.name);
        setCardNo(qCustomerData.card_no || '');
        setGstin(qCustomerData.gstin || '');
        setCustomerLoyaltyBalance(Number(qCustomerData.loyalty_points_balance) || 0);
        setShowCustomerPrompt(false);
        setError('');
        
        loadCustomerBookings();
        loadCustomerCoupons(customerMobile);
        fetchTodayPurchaseTotal(customerMobile);
        loadWalletData(customerMobile);
      } else if (!isLoadingCustomer && !isFetchingCustomer && customerMobile.length === 10) {
        // Customer not found — prompt for new customer
        setCustomerLoyaltyBalance(0);
        setShowCustomerPrompt(true);
        setWalletData(null);
      }
    } else {
      setShowCustomerPrompt(false);
      setCustomerLoyaltyBalance(0);
      setWalletData(null);
    }
  }, [customerMobile, qCustomerData, isLoadingCustomer, isFetchingCustomer]);

  const loadWalletData = async (mobile: string) => {
    try {
      setIsLoadingWallet(true);
      const res = await customersApi.getWallet(mobile);
      if (res.success) {
        setWalletData(res.data);
      }
    } catch (err) {
      console.error('Error loading wallet:', err);
    } finally {
      setIsLoadingWallet(false);
    }
  };

  const applyWalletItem = (item: any) => {
    const mode = item.type === 'Credit Coupon' ? 'Credit Coupon' : 'Order Advance';
    const reference = item.coupon_no || item.receipt_number || item.id;
    const amount = Number(item.amount);

    // Check if already applied
    const exists = paymentModes.find(pm => pm.mode === mode && pm.reference === reference);
    if (exists) {
      setError(`${mode} ${reference} is already applied.`);
      setTimeout(() => setError(''), 3000);
      return;
    }

    // Determine how much to apply: min(item.amount, remaining_net_payable)
    const totals = calculateTotals();
    const currentPaid = paymentModes.reduce((sum, pm) => sum + (Number(pm.amount) || 0), 0);
    const remaining = Math.max(0, totals.netPayable - currentPaid);
    
    if (remaining <= 0) {
      setError('Invoice is already fully paid.');
      setTimeout(() => setError(''), 3000);
      return;
    }

    const amountToApply = Math.min(amount, remaining);

    const newMode = { mode, amount: amountToApply, reference };
    
    // If we have a default 'Cash' mode with 0 amount, replace it
    if (paymentModes.length === 1 && paymentModes[0].mode === 'Cash' && paymentModes[0].amount === 0) {
      setPaymentModes([newMode]);
    } else {
      setPaymentModes([...paymentModes, newMode]);
    }
    
    setSuccess(`${mode} ${reference} of ₹${amountToApply.toLocaleString('en-IN')} applied!`);
    setTimeout(() => setSuccess(''), 3000);
  };

  const searchCustomers = async (query: string) => {
    if (!query.trim() || query.length < 3) {
      setCustomerSearchResults([]);
      return;
    }

    try {
      setIsSearchingCustomers(true);
      const res = await customersApi.findAll({ search: query });
      
      if (res.success && Array.isArray(res.data)) {
        setCustomerSearchResults(res.data);
      } else {
        setCustomerSearchResults([]);
      }
    } catch (err: any) {
      console.error('Error checking customer:', err);
      setCustomerSearchResults([]);
    } finally {
      setIsSearchingCustomers(false);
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
    
    // ANCHOR (v2.0): Prevent payment amount from exceeding net payable
    if (field === 'amount' && newModes[index].mode !== 'Approval') {
      const totals = calculateTotals();
      const otherPaidTotal = newModes
        .filter((m, i) => i !== index && m.mode !== 'Approval')
        .reduce((sum, m) => sum + (Number(m.amount) || 0), 0);
      
      const maxAllowed = Math.max(0, totals.netPayable - otherPaidTotal);
      
      if (Number(value) > maxAllowed) {
        setError(`Amount Paid cannot exceed Net Payable (₹${totals.netPayable.toFixed(2)})`);
        setTimeout(() => setError(''), 3000);
        value = maxAllowed;
      }
    }

    (newModes[index] as any)[field] = value;
    setPaymentModes(newModes);

    // Sync total amountPaid
    if (field === 'amount') {
      const total = newModes
        .filter(m => m.mode !== 'Approval') // Exclude Approval from paid total as it's pending
        .reduce((sum, m) => sum + (Number(m.amount) || 0), 0);
      setAmountPaid(total > 0 ? total.toFixed(2) : '');
    }
  };

  const selectCustomer = (customer: any) => {
    setCustomerMobile(customer.mobile);
    setCustomerName(customer.name);
    setGstin(customer.gstin || '');
    setCustomerLoyaltyBalance(Number(customer.loyalty_points_balance) || 0);
    setShowCustomerSearch(false);
    setCustomerSearchQuery('');
    setCustomerSearchResults([]);
  };

  const createNewCustomer = async () => {
    if (!(newCustomerName || '').trim()) {
      setError('Please enter customer name');
      return;
    }

    try {
      const res = await customersApi.create({
        mobile: customerMobile,
        name: (newCustomerName || '').trim(),
        email: (newCustomerEmail || '').trim() || null,
        birthday: newCustomerBirthday || null,
        anniversary: newCustomerAnniversary || null,
        address: (newCustomerAddress || '').trim() || null,
        gstin: (gstin || '').trim() || null,
        status: 'active',
      });

      if (!res.success) throw new Error(res.message || 'Failed to create customer');

      setCustomerName((newCustomerName || '').trim());
      setShowCustomerPrompt(false);
      // Show print card dialog
      if (res.data) {
        setCreatedCardCustomer(res.data);
      }
      // Reset form fields
      setNewCustomerName('');
      setNewCustomerEmail('');
      setNewCustomerBirthday('');
      setNewCustomerAnniversary('');
      setNewCustomerAddress('');
      setSuccess('New customer created successfully ✓');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const loadCustomerBookings = async () => {
    if (!customerMobile || (customerMobile.length !== 9 && customerMobile.length !== 10)) return;

    try {
      const res = await bookingsApi.findAll({ 
        customer_identity: customerMobile, 
        status: 'booked' 
      });

      if (res.success && Array.isArray(res.data) && res.data.length > 0) {
        const bookings = res.data;
        let addedCount = 0;
        
        // Auto-populate salesman/floor from the first booking
        if (bookings[0].salesman_id) {
          setSelectedSalesmanId(bookings[0].salesman_id);
        }
        if (bookings[0].floor) {
          setSelectedFloorId(bookings[0].floor);
        }

        for (const booking of bookings) {
          const rawItems = booking.items || booking.e_booking_items || [];
          const itemsToProcess: { barcode: string, salesman_id: string | null, booking_item_id: string | null }[] = [];
          
          // 1. Add main barcode if it exists (older bookings)
          if (booking.barcode_8digit) {
            itemsToProcess.push({ 
              barcode: booking.barcode_8digit, 
              salesman_id: booking.salesman_id || null,
              booking_item_id: null
            });
          }

          // 2. Add per-item salesmen (newer bookings)
          rawItems
            .filter((i: any) => !i.status || i.status === 'booked')
            .forEach((item: any) => {
              if (item.barcode_8digit) {
                itemsToProcess.push({ 
                  barcode: item.barcode_8digit, 
                  salesman_id: item.salesman_id || booking.salesman_id || null,
                  booking_item_id: item.id || null
                });
              }
            });

          for (const { barcode, salesman_id, booking_item_id } of itemsToProcess) {
            const itemInfo = await scanBarcode(barcode);
            if (itemInfo) {
              const productDescription = `${itemInfo.design_no} - ${itemInfo.product_group_name} - ${itemInfo.color_name} - ${itemInfo.size_name}${itemInfo.order_number ? ` (ORD:${itemInfo.order_number})` : ''}`;

              const { autoDiscount, autoDiscountPercent } = calculateAutoDiscount(itemInfo);
              
              const finalDiscountPercent = booking.discount_type === 'percent' 
                ? Number(booking.discount_amount) 
                : Number(autoDiscountPercent);
              
              const finalDiscountAmount = booking.discount_type === 'percent'
                ? (Number(itemInfo.mrp) * finalDiscountPercent) / 100
                : Number(autoDiscount);

              const itemName = String(itemInfo.product_group_name || itemInfo.design_no || '').toLowerCase();
              let finalGstLogic = itemInfo.gst_logic as GSTType;
              if (['saree', 'suit pc', 'suit piece', 'unstitched', 'fabric'].some(kw => itemName.includes(kw))) {
                finalGstLogic = 'FLAT_5';
              }

              setItems(prevItems => {
                // Deduplicate by booking_item_id if available, otherwise by barcode+booking_id
                const isAlreadyPresent = prevItems.some(item => {
                  if (booking_item_id && item.booking_item_id) {
                    return item.booking_item_id === booking_item_id;
                  }
                  // Fallback for older bookings without per-item IDs
                  return item.barcode_8digit === itemInfo.barcode_8digit && 
                         item.booking_id === booking.id &&
                         !item.booking_item_id;
                });

                if (isAlreadyPresent) return prevItems;

                addedCount++;
                return [...prevItems, {
                  tempId: `booking-${booking.id}-${barcode}-${Math.random().toString(36).substr(2, 9)}`,
                  barcode_8digit: itemInfo.barcode_8digit,
                  product_description: productDescription,
                  design_no: itemInfo.design_no,
                  mrp: Number(itemInfo.mrp),
                  discount: Number(finalDiscountAmount),
                  discount_percent: Number(finalDiscountPercent),
                  gst_logic: finalGstLogic,
                  order_number: itemInfo.order_number,
                  delivered: false,
                  hsn_code: itemInfo.hsn_code,
                  booking_id: booking.id,
                  booking_number: booking.booking_number,
                  booking_item_id: booking_item_id,
                  salesman_id: salesman_id || selectedSalesmanId,
                  quantity: 1,
                  max_quantity: 9999,
                  on_approval: false,
                }];
              });
            }
          }
        }

        if (addedCount > 0) {
          setSuccess(`${addedCount} booked item(s) added automatically`);
          setTimeout(() => setSuccess(''), 3000);
        }
      }
    } catch (err: any) {
      console.error('Error loading customer bookings:', err);
    }
  };

  const addManualItem = (item: any) => {
    const existingIndex = items.findIndex(i => i.barcode_8digit === item.barcode_8digit);
    if (existingIndex >= 0) {
      const existingItem = items[existingIndex];
      const maxAvailable = item.available_quantity || existingItem.max_quantity;
      if (existingItem.quantity >= maxAvailable) {
        setError(`Cannot add more than available stock (${maxAvailable})`);
        setTimeout(() => setError(''), 3000);
        return;
      }
      const newItems = [...items];
      newItems[existingIndex].quantity += 1;
      setItems(newItems);
      setShowManualSelect(false);
      setSearchQuery('');
      setSuccess('Item quantity increased');
      setTimeout(() => setSuccess(''), 2000);
      return;
    }

    const productDescription = `${item.design_no} - ${item.product_group_name} - ${item.color_name} - ${item.size_name}${item.order_number ? ` (ORD:${item.order_number})` : ''}`;

    const { autoDiscount, autoDiscountPercent } = calculateAutoDiscount(item);

    // ANCHOR (v1.5): Saree/Suit FLAT_5 override
    let finalGstLogic = item.gst_logic as GSTType;
    const itemName = String(item.product_group_name || item.design_no || '').toLowerCase();
    if (['saree', 'suit', 'shut', 'pc', 'piece', 'unstitched', 'fabric', 'sharara', 'lehenga'].some(kw => itemName.includes(kw))) {
      finalGstLogic = 'FLAT_5';
    }

    setItems([
      ...items,
      {
        tempId: `${item.barcode_8digit}-${Math.random().toString(36).substr(2, 9)}`,
        barcode_8digit: item.barcode_8digit,
        product_description: productDescription,
        design_no: item.design_no,
        mrp: item.mrp,
        discount: autoDiscount,
        discount_percent: autoDiscountPercent,
        gst_logic: finalGstLogic,
        order_number: item.order_number,
        delivered: false,
        hsn_code: item.hsn_code,
        booking_id: null,
        booking_number: null,
        booking_item_id: null,
        salesman_id: selectedSalesmanId || null,
        quantity: 1,
        max_quantity: item.available_quantity || 1,
        on_approval: false,
      },
    ]);

    setShowManualSelect(false);
    setSearchQuery('');
    setSuccess('Item added successfully');
    setTimeout(() => setSuccess(''), 2000);
  };

  const scanBarcodeCode = async () => {
    if (!barcodeInput.trim()) return;

    setError('');

    try {
      const data = await scanBarcode(barcodeInput.trim());

      if (!data) {
        setError('Item not found');
        return;
      }

      if (data.available_quantity <= 0) {
        setError('Item is out of stock');
        return;
      }

      const existingIndex = items.findIndex(item => item.barcode_8digit === data.barcode_8digit);
      if (existingIndex >= 0) {
        const existingItem = items[existingIndex];
        if (existingItem.quantity >= data.available_quantity) {
          setError(`Cannot add more than available stock (${data.available_quantity})`);
          return;
        }
        const newItems = [...items];
        newItems[existingIndex].quantity += 1;
        setItems(newItems);
        setBarcodeInput('');
        barcodeInputRef.current?.focus();
        setSuccess('Item quantity increased');
        setTimeout(() => setSuccess(''), 2000);
        return;
      }

      const productDescription = `${data.design_no} - ${data.product_group_name} - ${data.color_name} - ${data.size_name}${data.order_number ? ` (ORD:${data.order_number})` : ''}`;

      const { autoDiscount, autoDiscountPercent } = calculateAutoDiscount(data);

      setItems(prevItems => {
        let finalGstLogic = data.gst_logic as GSTType;
        const itemName = String(data.product_group_name || data.design_no || '').toLowerCase();
        if (['saree', 'suit', 'shut', 'pc', 'piece', 'unstitched', 'fabric', 'sharara', 'lehenga'].some(kw => itemName.includes(kw))) {
          finalGstLogic = 'FLAT_5';
        }

        return [
          ...prevItems,
          {
            tempId: `${data.barcode_8digit}-${Math.random().toString(36).substr(2, 9)}`,
            barcode_8digit: data.barcode_8digit,
            product_description: productDescription,
            design_no: data.design_no,
            mrp: Number(data.mrp),
            discount: autoDiscount,
            discount_percent: autoDiscountPercent,
            gst_logic: finalGstLogic,
            order_number: data.order_number,
            delivered: false,
            hsn_code: data.hsn_code,
            booking_id: null,
            booking_number: null,
            booking_item_id: null,
            salesman_id: selectedSalesmanId || null,
            quantity: 1,
            max_quantity: data.available_quantity || 1,
            on_approval: false,
          },
        ];
      });

      setBarcodeInput('');
      barcodeInputRef.current?.focus();
    } catch (err: any) {
      setError(err.message || 'Failed to scan item');
    }
  };

  const calculateAutoDiscount = (data: any) => {
    let autoDiscount = 0;
    let autoDiscountPercent = 0;

    // 1. Check if the item itself has a discount (from Inventory/Barcode level)
    if (data.discount_value && data.discount_value > 0) {
      const today = new Date();
      const startDate = data.discount_start_date ? new Date(data.discount_start_date) : null;
      const endDate = data.discount_end_date ? new Date(data.discount_end_date) : null;

      const isValidDate = (!startDate || today >= startDate) && (!endDate || today <= endDate);

      if (isValidDate) {
        if (data.discount_type === 'percentage') {
          autoDiscountPercent = data.discount_value;
          autoDiscount = (data.mrp * data.discount_value) / 100;
        } else if (data.discount_type === 'flat') {
          autoDiscount = data.discount_value;
          autoDiscountPercent = (data.discount_value / data.mrp) * 100;
        }
        return { autoDiscount, autoDiscountPercent };
      }
    }

    // 2. If no item-level discount, check master discounts
    if (discountMasters.length > 0) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      // Find first matching discount (already sorted by priority)
      const matchingDiscount = discountMasters.find(dm => {
        // Voucher-only discounts should NEVER apply automatically
        if (dm.is_voucher_only) return false;

        // Date check
        const start = dm.start_date ? new Date(dm.start_date) : null;
        const end = dm.end_date ? new Date(dm.end_date) : null;
        if (start) start.setHours(0, 0, 0, 0);
        if (end) end.setHours(23, 59, 59, 999);

        const dateMatch = (!start || today >= start) && (!end || today <= end);
        if (!dateMatch) return false;

        // Product group check
        // data.product_group can be id or object depending on source
        const productGroupId = typeof data.product_group === 'string' 
          ? data.product_group 
          : data.product_group?.id;

        const groupMatch = !dm.applicable_product_groups || 
                          dm.applicable_product_groups.length === 0 || 
                          dm.applicable_product_groups.includes(productGroupId);

        return groupMatch;
      });

      if (matchingDiscount) {
        const val = Number(matchingDiscount.discount_value || matchingDiscount.default_value);
        if (matchingDiscount.discount_type === 'percentage') {
          autoDiscountPercent = val;
          autoDiscount = (data.mrp * val) / 100;
        } else if (matchingDiscount.discount_type === 'flat') {
          autoDiscount = val;
          autoDiscountPercent = (val / data.mrp) * 100;
        }
      }
    }

    return { autoDiscount, autoDiscountPercent };
  };

  const removeItem = (tempId: string) => {
    setItems(items.filter(item => item.tempId !== tempId));
  };

  const updateDiscount = (tempId: string, rawValue: any, isPercent: boolean) => {
    const value = rawValue === '' ? 0 : parseFloat(rawValue) || 0;
    setItems(items.map(item => {
      if (item.tempId === tempId) {
        if (isPercent) {
          const discountAmount = (item.mrp * value) / 100;
          return {
            ...item,
            discount_percent: value,
            discount: discountAmount,
          };
        } else {
          const discountPercent = (value / item.mrp) * 100;
          return {
            ...item,
            discount: value,
            discount_percent: discountPercent,
          };
        }
      }
      return item;
    }));
  };

  const updateQuantity = (tempId: string, rawValue: string) => {
    let value = parseInt(rawValue);
    if (isNaN(value) || value < 1) return;
    
    setItems(items.map(item => {
      if (item.tempId === tempId) {
        if (value > item.max_quantity) {
          setError(`Cannot exceed available stock (${item.max_quantity})`);
          setTimeout(() => setError(''), 3000);
          value = item.max_quantity;
        }
        return { ...item, quantity: value };
      }
      return item;
    }));
  };

  const toggleItemApproval = (tempId: string) => {
    setItems(items.map(item => {
      if (item.tempId === tempId) {
        return { ...item, on_approval: !item.on_approval };
      }
      return item;
    }));
  };

  useEffect(() => {
    if (editInvoiceId && isLoadingInvoice) return;

    // We calculate the net ratio of the bill to ensure Approval reflects the discounted price
    const totals = calculateTotals();
    const netRatio = totals.totalMrp > 0 ? (totals.netPayable / totals.totalMrp) : 1;

    const approvalTotal = items
      .filter(i => i.on_approval)
      .reduce((sum, i) => {
        const itemMrpTotal = Number(i.mrp) * (i.quantity || 1);
        return sum + (itemMrpTotal * netRatio);
      }, 0);

    setPaymentModes(prev => {
      const otherModes = prev.filter(p => p.mode !== 'Approval');
      if (approvalTotal > 0) {
        return [...otherModes, { mode: 'Approval', amount: Number(Math.round(approvalTotal)), reference: 'Auto-calculated from items' }];
      }
      return otherModes;
    });
  }, [items, specialDiscount, appliedVoucher, redemptionPoints, editInvoiceId, isLoadingInvoice]);

  // Unified payment synchronization: Ensure amountPaid reflects TOTAL from all breakdown modes
  useEffect(() => {
    // ANCHOR (v2.0): Exclude Approval mode from amountPaid so it correctly shows as Pending in UI
    const totalFromBreakdown = paymentModes
      .filter(m => m.mode !== 'Approval')
      .reduce((sum, m) => sum + (Number(m.amount) || 0), 0);
    const newAmountPaid = totalFromBreakdown.toFixed(2);
    if (amountPaid !== newAmountPaid) {
      setAmountPaid(newAmountPaid);
    }
  }, [paymentModes]);

  // No longer auto-filtering payment modes here to prevent race conditions during Edit load.
  // Coupons are removed explicitly via the removeCoupon function.

  const toggleItemDelivery = (tempId: string) => {
    setItems(items.map(item => {
      if (item.tempId === tempId) {
        return { ...item, delivered: !item.delivered };
      }
      return item;
    }));
  };

  const handleApplyVoucher = async () => {
    if (!voucherCode.trim()) return;
    
    setIsValidatingVoucher(true);
    setError('');
    try {
      const res = await vouchersApi.validate(voucherCode.trim());
      if (res.success && res.data) {
        setAppliedVoucher(res.data);
        setSuccess('Voucher applied successfully!');
        setTimeout(() => setSuccess(''), 3000);
      } else {
        setError(res.message || 'Invalid or expired voucher');
        setAppliedVoucher(null);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to validate voucher');
    } finally {
      setIsValidatingVoucher(false);
    }
  };

  const removeVoucher = () => {
    setAppliedVoucher(null);
    setVoucherCode('');
  };

  const loadCustomerCoupons = async (mobile: string) => {
    try {
      const res = await creditCouponsApi.getByCustomer(mobile);
      if (res.success && Array.isArray(res.data) && res.data.length > 0) {
        // Automatically suggest first active coupon if not already using one
        if (!appliedCoupon) {
          setCouponCode(res.data[0].coupon_no);
        }
      }
    } catch (err) {
      console.error('Error loading customer coupons:', err);
    }
  };

  const handleApplyCoupon = async () => {
    if (!couponCode.trim()) return;
    setIsValidatingCoupon(true);
    setError('');
    try {
      const res = await creditCouponsApi.validate(couponCode.trim());
      if (res.success && res.data) {
        const coupon = res.data;
        setAppliedCoupon(coupon);
        
        // Calculate amount to apply (cap at net payable)
        const totals = calculateTotals();
        const amountToApply = Math.min(Number(coupon.amount), totals.netPayable);

        setPaymentModes(prev => {
          const others = prev.filter(p => p.mode !== 'Credit Coupon');
          return [...others, { 
            mode: 'Credit Coupon', 
            amount: Number(amountToApply.toFixed(2)), 
            reference: coupon.coupon_no 
          }];
        });

        setSuccess('Credit coupon applied successfully');
        setTimeout(() => setSuccess(''), 3000);
      } else {
        setError(res.message || 'Invalid coupon');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to validate coupon');
    } finally {
      setIsValidatingCoupon(false);
    }
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
    setCouponCode('');
    setPaymentModes(prev => prev.filter(p => p.mode !== 'Credit Coupon'));
  };

  const fetchTodayPurchaseTotal = async (mobile: string) => {
    try {
      if (!mobile || mobile.length < 9) {
        setTodayPurchaseTotal(0);
        return;
      }
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      let query = supabase
        .from('sales_invoices')
        .select('net_payable')
        .eq('customer_mobile', mobile)
        .eq('startDate', today.toISOString().split('T')[0]);

      if (editInvoiceId) {
        query = query.neq('id', editInvoiceId);
      }

      const { data, error } = await query;

      if (error) throw error;

      const total = (data || []).reduce((sum: number, inv: any) => sum + (Number(inv.net_payable) || 0), 0);
      setTodayPurchaseTotal(total);
    } catch (err) {
      console.error('Error fetching today purchase total:', err);
    }
  };

  const calculateTotals = () => {
    let totalMrp = 0;
    let totalItemDiscountAmount = 0;

    items.forEach(item => {
      const qty = item.quantity || 1;
      totalMrp += (Number(item.mrp) || 0) * qty;
      totalItemDiscountAmount += (Number(item.discount) || 0) * qty;
    });

    const voucherDiscountAmount = calculateVoucherDiscount(totalMrp);
    const useVoucher = appliedVoucher && (voucherDiscountAmount > totalItemDiscountAmount);

    const redemptionValuePerPoint = loyaltyConfig ? (Number(loyaltyConfig.redemption_value_per_point) || 1) : 1;
    const loyaltyRedemptionAmount = (Number(redemptionPoints) || 0) * redemptionValuePerPoint;
    const specialDiscAmount = Number(specialDiscount) || 0;
    
    // total extra discount to distribute: (voucher OR item-discounts) + special + loyalty
    const totalExtraDiscount = (useVoucher ? voucherDiscountAmount : 0) + specialDiscAmount + loyaltyRedemptionAmount;
    
    let totalBasePrice = 0;
    let totalGst = 0;

    items.forEach(item => {
      const qty = item.quantity || 1;
      const itemMrpTotal = (Number(item.mrp) || 0) * qty;
      
      let effectiveDiscountTotal = 0;
      if (totalMrp > 0) {
        if (useVoucher) {
          // If using voucher, we distribute the entire "Header Discount Bundle"
          effectiveDiscountTotal = (itemMrpTotal / totalMrp) * totalExtraDiscount;
        } else {
          // If using item discounts, we keep item's own disc and add share of Special+Loyalty
          const baseItemDisc = (Number(item.discount) || 0) * qty;
          const proportionalExtra = (itemMrpTotal / totalMrp) * (specialDiscAmount + loyaltyRedemptionAmount);
          effectiveDiscountTotal = baseItemDisc + proportionalExtra;
        }
      }
      
      const mrpAfterDiscount = itemMrpTotal - effectiveDiscountTotal;
      const reverseGst = calculateReverseGST(mrpAfterDiscount, item.gst_logic);

      totalBasePrice += reverseGst.basePrice;
      totalGst += reverseGst.gstAmount;
    });

    // Add Additional Charges
    totalBasePrice += additionalCharges.amount;
    totalGst += additionalCharges.gstAmount;

    // Take the higher of item discounts or voucher discount for UI display
    let finalDiscountValue = totalItemDiscountAmount;
    let usedVoucherDiscountValue = false;

    if (useVoucher) {
      finalDiscountValue = voucherDiscountAmount;
      usedVoucherDiscountValue = true;
    }

    // NEW: Prioritize the amount entered in the payment breakdown for the coupon
    // NEW: Strictly use the amount from the breakdown. No dangerous fallbacks.
    const couponMode = paymentModes.find(pm => pm.mode === 'Credit Coupon');
    const couponAmount = couponMode ? Number(couponMode.amount) : 0;
    
    // Net Payable is total - all discounts - coupons + charges, rounded
    const rawNetPayable = totalMrp - finalDiscountValue - loyaltyRedemptionAmount - specialDiscAmount + additionalCharges.total;
    const netPayable = Math.max(0, Math.round(Number(rawNetPayable) || 0));

    // Calculate expected amount (100% for delivered, 50% for pending)
    let expectedAmount = 0;
    if (totalMrp > 0) {
      const netRatio = (rawNetPayable - additionalCharges.total) / totalMrp;
      items.forEach(item => {
        // We use the proportional discount for each item to calculate its Selling Price
        const itemSellingPrice = item.mrp * netRatio; 
        if (item.delivered) {
          expectedAmount += itemSellingPrice;
        } else {
          expectedAmount += itemSellingPrice * 0.5;
        }
      });
      // Add additional charges to expected amount (usually paid upfront/full)
      expectedAmount += additionalCharges.total;
    }

    return {
      totalMrp,
      totalDiscount: finalDiscountValue,
      voucherDiscount: usedVoucherDiscountValue ? voucherDiscountAmount : 0,
      itemDiscount: !usedVoucherDiscountValue ? totalItemDiscountAmount : 0,
      taxableValue: totalBasePrice,
      totalGst,
      netPayable,
      expectedAmount: Math.max(0, Math.round(expectedAmount)),
      loyaltyRedemptionAmount,
      loyalty_redemption_amount: loyaltyRedemptionAmount,
      special_discount: specialDiscAmount,
      couponAmount,
      balanceDue: Math.max(0, netPayable - couponAmount),
      useVoucher: usedVoucherDiscountValue,
      approvalTotal: items
        .filter(i => i.on_approval)
        .reduce((sum, i) => {
          const itemMrpTotal = Number(i.mrp) * (i.quantity || 1);
          const rawNetPayableWithoutCharges = totalMrp - finalDiscountValue - loyaltyRedemptionAmount - specialDiscAmount;
          const netRatio = totalMrp > 0 ? (rawNetPayableWithoutCharges / totalMrp) : 1;
          return sum + (itemMrpTotal * netRatio);
        }, 0),
    };
  };

  const calculateVoucherDiscount = (totalMrp: number) => {
    if (appliedVoucher && appliedVoucher.discount_master) {
      const dm = appliedVoucher.discount_master;
      const val = Number(dm.discount_value || dm.default_value);
      if (dm.discount_type === 'percentage') {
        return (totalMrp * val) / 100;
      }
      return Math.min(val, totalMrp);
    }
    return 0;
  };

  const generateInvoice = async () => {
    if (items.length === 0) {
      setError('Please add items to the bill');
      return;
    }

    if (!customerMobile || (customerMobile.length !== 10 && customerMobile.length !== 9)) {
      setError('Please enter valid customer mobile number');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const totals = calculateTotals();

      // Normalize payment breakdown so total paid never exceeds net payable.
      // This is important for wallet items (Credit Coupon / Order Advance) so that unused balance stays for future.
      let remainingPayable = Number(totals.netPayable) || 0;
      const normalizedPaymentModes = paymentModes.map((pm) => {
        if (pm.mode === 'Approval') return { ...pm };
        const rawAmount = Number(pm.amount) || 0;
        const appliedAmount = Math.max(0, Math.min(rawAmount, remainingPayable));
        remainingPayable = Math.max(0, remainingPayable - appliedAmount);
        return { ...pm, amount: appliedAmount };
      });

      // 1. Validations
      const rawTotalPaid = paymentModes
        .filter(m => m.mode !== 'Approval')
        .reduce((sum, m) => sum + (Number(m.amount) || 0), 0);

      if (rawTotalPaid > totals.netPayable + 0.1) { // 10 paise buffer for rounding
        setError(`Total amount paid (₹${rawTotalPaid.toFixed(2)}) exceeds net payable (₹${totals.netPayable.toFixed(2)}). Please adjust the payment breakdown.`);
        setLoading(false);
        return;
      }

      if (!appliedVoucher && user?.role !== 'Admin') {
        const highDiscountLimit = 0.3001; // Increase limit to 30%
        const highDiscountItem = items.find(i => (i.discount / (i.mrp || 1)) > highDiscountLimit);
        if (highDiscountItem) {
          setError(`Item ${highDiscountItem.barcode_8digit} has a discount higher than 30%. Manager approval or voucher is required for higher discounts.`);
          setLoading(false);
          return;
        }
      }

      const missingCouponRef = normalizedPaymentModes.find(pm => (
        pm.mode === 'Credit Coupon' &&
        (Number(pm.amount) || 0) > 0 &&
        !String(pm.reference || '').trim()
      ));
      if (missingCouponRef) {
        setError(`Please select Credit Coupon from Wallet (click) or enter Reference/Notes.`);
        setLoading(false);
        return;
      }

      const realMoneyPaid = normalizedPaymentModes
        .filter(m => m.mode !== 'Approval')
        .reduce((sum, m) => sum + (Number(m.amount) || 0), 0);

      const aggregateTotal = todayPurchaseTotal + totals.netPayable;
      if (aggregateTotal > 200000 && (!panNo || !aadharNo)) {
        setError(`PAN and Aadhar details are required for transactions above ₹200,000.`);
        setLoading(false);
        return;
      }

      // 2. Prepare Payload & GST Details
      let cgst_5_total = 0, sgst_5_total = 0, cgst_18_total = 0, sgst_18_total = 0;
      let igst_5_total = 0, igst_18_total = 0;

      const totalExtraHeaderDiscount = (totals.useVoucher ? totals.voucherDiscount : 0) + totals.special_discount + totals.loyalty_redemption_amount;
      const justExtraHeaderDiscount = totals.special_discount + totals.loyalty_redemption_amount;

      const invoiceItems = items.map((item, index) => {
        const qty = item.quantity || 1;
        const itemMrpTotal = (Number(item.mrp) || 0) * qty;

        let effectiveDiscountTotal = 0;
        if (totals.totalMrp > 0) {
          if (totals.useVoucher) {
            effectiveDiscountTotal = (itemMrpTotal / totals.totalMrp) * totalExtraHeaderDiscount;
          } else {
            const baseItemDisc = (Number(item.discount) || 0) * qty;
            const proportionalExtra = (itemMrpTotal / totals.totalMrp) * justExtraHeaderDiscount;
            effectiveDiscountTotal = baseItemDisc + proportionalExtra;
          }
        }

        const mrpAfterDiscount = itemMrpTotal - effectiveDiscountTotal;
        const reverseGst = calculateReverseGST(mrpAfterDiscount, item.gst_logic);
        const itemGstBreakdown = calculateGSTBreakdown(reverseGst.gstAmount, gstType);

        if (gstType === 'CGST_SGST') {
          if (reverseGst.gstPercentage === 5) {
            cgst_5_total += itemGstBreakdown.cgstAmount;
            sgst_5_total += itemGstBreakdown.sgstAmount;
          } else {
            cgst_18_total += itemGstBreakdown.cgstAmount;
            sgst_18_total += itemGstBreakdown.sgstAmount;
          }
        } else {
          if (reverseGst.gstPercentage === 5) {
            igst_5_total += itemGstBreakdown.igstAmount;
          } else {
            igst_18_total += itemGstBreakdown.igstAmount;
          }
        }

        return {
          sr_no: index + 1,
          barcode_8digit: item.barcode_8digit,
          design_no: item.design_no,
          product_description: item.product_description,
          hsn_code: item.hsn_code || (reverseGst.gstPercentage === 5 ? '6404' : '6403'),
          mrp: item.mrp,
          discount: effectiveDiscountTotal / qty,
          quantity: qty,
          taxable_value: reverseGst.basePrice,
          gst_percentage: reverseGst.gstPercentage,
          gst_logic: item.gst_logic,
          gst_type: gstType,
          cgst_percentage: gstType === 'CGST_SGST' ? reverseGst.gstPercentage / 2 : 0,
          cgst_amount: itemGstBreakdown.cgstAmount,
          sgst_percentage: gstType === 'CGST_SGST' ? reverseGst.gstPercentage / 2 : 0,
          sgst_amount: itemGstBreakdown.sgstAmount,
          igst_percentage: gstType === 'IGST' ? reverseGst.gstPercentage : 0,
          igst_amount: itemGstBreakdown.igstAmount,
          total_value: mrpAfterDiscount,
          selling_price: mrpAfterDiscount / qty,
          salesman_id: item.salesman_id || selectedSalesmanId || user?.mapped_salesman || null,
          on_approval: item.on_approval,
          delivered: item.delivered,
          delivery_date: item.delivered ? new Date().toISOString().split('T')[0] : null,
          expected_delivery_date: !item.delivered && expectedDeliveryDate ? expectedDeliveryDate : null,
        };
      });

      const chargesRate = Number(additionalCharges.gstRate);
      const chargesGst = Number(additionalCharges.gstAmount);
      const actualAmountPaid = Math.min(realMoneyPaid, totals.netPayable);
      const amountPending = Math.max(0, totals.netPayable - actualAmountPaid);

      const invoiceData = {
        invoice_date: invoiceDate,
        customer_mobile: (customerMobile || '').trim(),
        customer_name: (customerName || '').trim(),
        customer_gstin: (gstin || '').trim() || null,
        total_mrp: totals.totalMrp,
        total_discount: totals.totalDiscount,
        taxable_value: totals.taxableValue,
        total_gst: totals.totalGst,
        gst_type: gstType,
        cgst_5: cgst_5_total + (gstType === 'CGST_SGST' && chargesRate === 5 ? chargesGst / 2 : 0),
        sgst_5: sgst_5_total + (gstType === 'CGST_SGST' && chargesRate === 5 ? chargesGst / 2 : 0),
        cgst_18: cgst_18_total + (gstType === 'CGST_SGST' && chargesRate === 18 ? chargesGst / 2 : 0),
        sgst_18: sgst_18_total + (gstType === 'CGST_SGST' && chargesRate === 18 ? chargesGst / 2 : 0),
        igst_5: igst_5_total + (gstType === 'IGST' && chargesRate === 5 ? chargesGst : 0),
        igst_18: igst_18_total + (gstType === 'IGST' && chargesRate === 18 ? chargesGst : 0),
        net_payable: totals.netPayable,
        payment_mode: normalizedPaymentModes[0]?.mode || 'Cash',
        payment_details: normalizedPaymentModes.map(pm => ({
          mode: pm.mode,
          amount: Number(pm.amount) || 0,
          reference: pm.reference || ''
        })),
        amount_paid: actualAmountPaid,
        amount_pending: amountPending,
        payment_status: amountPending === 0 ? 'paid' : (actualAmountPaid > 0 ? 'partial' : 'pending'),
        pan_no: panNo || null,
        aadhar_no: aadharNo || null,
        salesman_id: selectedSalesmanId || null,
        created_by: user?.id || null,
        customer_id: null,
        booking_ids: [...new Set(items.map(i => i.booking_id).filter(Boolean))],
        voucher_id: appliedVoucher?.id || null,
        voucher_code: (voucherCode || '').trim() || null,
        voucher_discount: totals.voucherDiscount || 0,
        coupon_no: appliedCoupon?.coupon_no || null,
        coupon_amount: totals.couponAmount || 0,
        loyalty_points_redeemed: Number(redemptionPoints) || 0,
        loyalty_redemption_amount: totals.loyaltyRedemptionAmount || 0,
        special_discount: Number(specialDiscount) || 0,
        additional_charges_base: Number(additionalCharges.amount) || 0,
        additional_charges_gst_rate: Number(additionalCharges.gstRate) || 0,
        additional_charges_gst: Number(additionalCharges.gstAmount) || 0,
        additional_charges_total: Number(additionalCharges.total) || 0,
        floor_id: selectedFloorId || null,
        items: invoiceItems,
      };

      console.log(`[Billing] Saving Invoice Payload:`, JSON.stringify(invoiceData, null, 2));

      // 3. API Call using mutations
      const res = editInvoiceId 
        ? await updateInvoiceMutation.mutateAsync({ id: editInvoiceId, data: invoiceData })
        : await createInvoiceMutation.mutateAsync(invoiceData);
      
      // The mutation hook already throws if res.success is false, 
      // and it returns res.data directly. So 'res' here is the invoice object.

      // 4. Success Handling

      setSuccess(`Invoice ${res.invoice_number} ${editInvoiceId ? 'updated' : 'generated'} successfully!`);
      setLastGeneratedInvoiceId(res.id);
      setShowInvoicePDF(true);
      
      if (editInvoiceId && onEditComplete) {
        setTimeout(() => {
          onEditComplete();
        }, 1500);
      } else if (!editInvoiceId) {
        // Reset form
        setItems([]);
        setCustomerMobile('');
        setCustomerName('');
        setAmountPaid('');
        setPaymentModes([{ mode: 'Cash', amount: 0, reference: '' }]);
        setSpecialDiscount('0');
        setRedemptionPoints(0);
        setVoucherCode('');
        setAppliedVoucher(null);
        setAppliedCoupon(null);
        setAdditionalCharges({ amount: 0, gstRate: 5, gstAmount: 0, total: 0 });
        setGstin('');
        setPanNo('');
        setAadharNo('');
        setCardNo('');
        setBarcodeInput('');
        setSelectedBookingNo('');

        setTimeout(() => {
          setSuccess('');
          setLastGeneratedInvoiceId(null);
          loadAvailableItems();
        }, 60000);
      }

    } catch (err: any) {
      console.error('Error processing generating/updating invoice:', err);
      setError(err.message || 'Failed to process invoice');
    } finally {
      setLoading(false);
    }
  };

  const totals = items.length > 0 ? calculateTotals() : null;

  return (
    <div className="w-full min-w-0 overflow-hidden space-y-4 p-4 md:p-6 lg:p-8">
      <Card className="mt-2">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4 border-b">
          <div className="flex items-center">
            <Scan className="w-8 h-8 text-emerald-600 mr-3" />
            <CardTitle className="text-xl font-bold">{editInvoiceId ? 'Edit Sales Invoice' : 'Billing'}</CardTitle>
          </div>
          {editInvoiceId && onEditComplete && (
            <Button variant="outline" onClick={onEditComplete} className="text-xs">
              <X className="w-4 h-4 mr-2" />
              Cancel Edit
            </Button>
          )}
        </CardHeader>

        <CardContent className="relative p-0 pt-6 px-4 md:px-6">
          {(isLoadingInvoice || createInvoiceMutation.isPending || updateInvoiceMutation.isPending) && (
            <div className="absolute inset-0 bg-white/60 backdrop-blur-sm z-50 flex items-center justify-center rounded-b-xl">
              <div className="flex flex-col items-center gap-3">
                <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-emerald-600"></div>
                <p className="text-sm font-medium text-emerald-800">
                  {isLoadingInvoice ? 'Loading invoice data...' : 'Saving invoice...'}
                </p>
              </div>
            </div>
          )}
          {/* Customer Details - responsive grid */}
          <div className="space-y-4 p-4 border rounded-lg bg-gray-50/50 mb-6 border-slate-200">
            <div className="font-bold text-gray-700 border-b pb-2 mb-2 text-sm uppercase tracking-wider">Customer Details</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Card No */}
              <div className="col-span-1 md:col-span-2 lg:col-span-4">
                <Label htmlFor="bookingSearch" className="text-blue-700 font-bold mb-1 block uppercase text-xs tracking-wider">Search E-Booking Number</Label>
                <div className="flex gap-2">
                  <div className="flex-1">
                    <SearchableSelect
                      options={allBookings.map(b => ({ 
                        id: b.booking_number, 
                        name: `${b.booking_number} - ${b.customer_identity} (${b.items?.length || 0} items)` 
                      }))}
                      value={selectedBookingNo}
                      onChange={(val) => {
                        setSelectedBookingNo(val);
                        const booking = allBookings.find(b => b.booking_number === val);
                        if (booking) {
                          setCustomerMobile(booking.customer_identity);
                          if (booking.salesman_id) setSelectedSalesmanId(booking.salesman_id);
                          if (booking.floor) setSelectedFloorId(booking.floor);
                          // Name will be fetched by checkCustomerExists triggered by customerMobile change
                        }
                      }}
                      placeholder="Search or select E-Booking number..."
                      className="bg-white border-blue-200"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={loadAllBookings}
                    className="border-blue-200 text-blue-600 hover:bg-blue-50 px-3"
                    title="Refresh Bookings"
                  >
                    <Plus className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              <div>
                <Label htmlFor="cardNo">Loyalty Card No.</Label>
                <Input
                  id="cardNo"
                  value={cardNo}
                  placeholder="Scan or type PSH..."
                  className="bg-white font-mono"
                  onChange={(e) => {
                    const val = e.target.value.toUpperCase();
                    checkByCard(val);
                  }}
                />
              </div>
              <div>
                <Label htmlFor="customerMobile">Customer Mobile</Label>
                <div className="flex gap-2">
                  <Input
                    id="customerMobile"
                    value={customerMobile}
                    onChange={(e) => setCustomerMobile(e.target.value.replace(/\D/g, ''))}
                    placeholder="Mobile number"
                    maxLength={10}
                    className="bg-white"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => setShowCustomerSearch(!showCustomerSearch)}
                  >
                    <Search className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <div>
                <Label htmlFor="customerName">Customer Name</Label>
                <Input
                  id="customerName"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Customer name"
                  className="bg-white"
                  readOnly={(customerMobile.length === 9 || customerMobile.length === 10) && customerName !== ''}
                />
              </div>

              <div>
                <Label htmlFor="gstin">GSTIN</Label>
                <Input
                  id="gstin"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="Customer GSTIN"
                  className="bg-white"
                />
              </div>
              <div>
                <Label htmlFor="invoiceDate">Invoice Date</Label>
                <Input
                  id="invoiceDate"
                  type="date"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className="bg-white"
                />
              </div>
                {customerName && (customerMobile.length === 9 || customerMobile.length === 10) && (
                  <div className="mt-1 flex flex-col gap-1">
                    <p className="text-xs text-green-700 font-semibold flex items-center gap-1">
                      <CheckCircle className="w-3 h-3" /> Customer found
                    </p>
                    {todayPurchaseTotal > 0 && (
                      <p className={`text-xs font-bold px-2 py-0.5 rounded ${
                        todayPurchaseTotal > 150000 ? 'bg-orange-100 text-orange-700 animate-pulse' : 'bg-blue-100 text-blue-700'
                      }`}>
                        Today's Previous: ₹{todayPurchaseTotal.toLocaleString('en-IN')}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="panNo">PAN Number</Label>
                  <Input
                    id="panNo"
                    value={panNo}
                    onChange={(e) => setPanNo(e.target.value.toUpperCase())}
                    placeholder="Optional (Req > 200k)"
                    className="bg-white"
                  />
                </div>
                <div>
                  <Label htmlFor="aadharNo">Aadhar Number</Label>
                  <Input
                    id="aadharNo"
                    value={aadharNo}
                    onChange={(e) => setAadharNo(e.target.value.replace(/\D/g, ''))}
                    placeholder="Optional (Req > 200k)"
                    maxLength={12}
                    className="bg-white"
                  />
                </div>
              </div>
            </div>

          

          <div className="bg-emerald-50/50 p-4 border-2 border-emerald-100 rounded-lg mb-6">
            <div className="flex flex-col md:flex-row items-end gap-4">
              <div className="flex-1">
                <Label className="mb-2 block text-emerald-800 font-bold">Primary Salesman (For Invoice Header)</Label>
                <SearchableSelect
                  options={salesmen.map(s => ({ id: s.id, name: `${s.salesman_code} - ${s.name}` }))}
                  value={selectedSalesmanId}
                  onChange={setSelectedSalesmanId}
                  placeholder="Select Lead Salesman"
                  className="bg-white border-emerald-200"
                />
              </div>
              <div className="flex-1">
                <Label className="mb-2 block text-emerald-800 font-bold">Billing Floor</Label>
                <select
                  value={selectedFloorId}
                  onChange={(e) => setSelectedFloorId(e.target.value)}
                  className="w-full px-3 py-3 border-2 border-emerald-200 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  <option value="">Select Floor</option>
                  {floors.map(f => (
                    <option key={f.id} value={f.id}>{f.name}</option>
                  ))}
                </select>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (!selectedSalesmanId) return;
                  if (confirm('Apply this salesman to ALL items in the bill?')) {
                    setItems(items.map(item => ({ ...item, salesman_id: selectedSalesmanId })));
                  }
                }}
                className="border-emerald-300 text-emerald-700 hover:bg-emerald-100 whitespace-nowrap"
                disabled={!selectedSalesmanId || items.length === 0}
              >
                Apply to All Items
              </Button>
            </div>
            <p className="text-[10px] text-emerald-600 mt-2 italic">
              * This salesman will be saved at the invoice header. Individual items can still have different salesmen assigned in the table below.
            </p>
          </div>

        <div className="flex gap-4 mb-6">
          <div className="flex-1">
            <Label className="mb-2 block">
              Scan 8-Digit Barcode <span className="text-emerald-600 text-xs">(Use 8-digit code)</span>
            </Label>
            <Input
              ref={barcodeInputRef}
              type="text"
              value={barcodeInput}
              onChange={(e) => setBarcodeInput(e.target.value)}
              onKeyPress={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  scanBarcodeCode();
                }
              }}
              placeholder="Enter 8-digit code"
              maxLength={8}
            />
          </div>
          <div className="flex items-end gap-2">
            <Button
              onClick={scanBarcodeCode}
              className="px-6 py-2 flex items-center gap-2 shadow-md"
            >
              <Scan className="w-5 h-5" />
              Scan
            </Button>
            <Button
              onClick={() => setShowManualSelect(true)}
              variant="secondary"
              className="px-6 py-2 flex items-center gap-2 shadow-md"
            >
              <Search className="w-5 h-5" />
              Select
            </Button>
          </div>
        </div>

        {error && (
          <div className="bg-gradient-to-r from-red-50 to-red-100 border-2 border-red-300 text-red-700 p-3 rounded-lg mb-4">
            {error}
          </div>
        )}

        {success && (
          <div className="bg-gradient-to-r from-green-50 to-green-100 border-2 border-green-300 text-green-700 p-3 rounded-lg mb-4 flex items-center justify-between">
            <span>{success}</span>
            {lastGeneratedInvoiceId && (
              <Button
                onClick={() => setShowInvoicePDF(true)}
                className="ml-4 flex items-center gap-2 shadow-md"
              >
                <Eye className="w-4 h-4" />
                View Invoice
              </Button>
            )}
          </div>
        )}

        <div className="border-2 border-gray-200 rounded-lg overflow-x-auto mb-6 shadow-md">
          <table className="w-full min-w-[1000px]">
            <thead className="bg-gradient-to-r from-emerald-100 to-teal-100 sticky top-0 z-10 shadow-sm">
              <tr>
                <th className="w-10 px-2 py-4 text-left text-xs font-bold text-gray-700 uppercase">Sr</th>
                <th className="w-28 px-4 py-4 text-left text-xs font-bold text-gray-700 uppercase">8-Digit Code</th>
                <th className="px-4 py-4 text-left text-xs font-bold text-gray-700 uppercase">Description</th>
                <th className="w-20 px-3 py-4 text-left text-xs font-bold text-gray-700 uppercase">HSN</th>
                <th className="w-16 px-2 py-4 text-right text-xs font-bold text-gray-700 uppercase">Qty</th>
                <th className="w-24 px-4 py-4 text-right text-xs font-bold text-gray-700 uppercase">MRP</th>
                <th className="w-20 px-2 py-4 text-right text-xs font-bold text-gray-700 uppercase">Disc %</th>
                <th className="w-24 px-2 py-4 text-right text-xs font-bold text-gray-700 uppercase">Disc ₹</th>
                <th className="w-16 px-2 py-4 text-right text-xs font-bold text-gray-700 uppercase">GST</th>
                <th className="w-28 px-4 py-4 text-right text-xs font-bold text-gray-700 uppercase">Total</th>
                <th className="w-32 px-4 py-4 text-left text-xs font-bold text-gray-700 uppercase">Salesman</th>
                <th className="w-16 px-2 py-4 text-center text-xs font-bold text-gray-700 uppercase">Deliv</th>
                <th className="w-16 px-2 py-4 text-center text-xs font-bold text-gray-700 uppercase">Appr</th>
                <th className="w-16 px-2 py-4 text-center text-xs font-bold text-gray-700 uppercase">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y-2 divide-gray-200">
              {items.map((item, index) => {
                const qty = item.quantity || 1;
                const itemMrpTotal = (Number(item.mrp) || 0) * qty;

                // Sync with calculateTotals logic to show effective price after ALL discounts
                let effectiveDiscountTotal = (Number(item.discount) || 0) * qty;
                if (totals && totals.totalMrp > 0) {
                  if (totals.useVoucher) {
                    // When voucher is active, it overrides item-level discounts if it's better
                    effectiveDiscountTotal = (itemMrpTotal / totals.totalMrp) * (totals.voucherDiscount + totals.special_discount + totals.loyalty_redemption_amount);
                  } else {
                    // Otherwise, add pro-rata share of header discounts to the item's own discount
                    effectiveDiscountTotal += (itemMrpTotal / totals.totalMrp) * (totals.special_discount + totals.loyalty_redemption_amount);
                  }
                }

                const mrpAfterDiscount = itemMrpTotal - effectiveDiscountTotal;
                const reverseGst = calculateReverseGST(mrpAfterDiscount, item.gst_logic);

                return (
                  <tr key={item.tempId} className="hover:bg-emerald-50 transition-colors">
                    <td className="px-3 py-3 text-sm font-medium">{index + 1}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col">
                        <span className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white px-2 py-1 rounded font-bold text-sm w-fit">
                          {item.barcode_8digit}
                        </span>
                        {item.booking_number && (
                          <span className="text-[10px] text-blue-600 font-semibold uppercase mt-1">
                            Booking: {item.booking_number}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm">{item.product_description}</td>
                    <td className="px-4 py-3 text-sm">{item.hsn_code}</td>
                    <td className="px-4 py-3 text-right">
                      <Input
                        type="number"
                        min="1"
                        max={item.max_quantity}
                        value={item.quantity === 0 ? '' : item.quantity}
                        onChange={(e) => updateQuantity(item.tempId, e.target.value)}
                        className="w-16 px-2 py-1 text-sm text-right font-bold ml-auto"
                      />
                    </td>
                    <td className="px-4 py-3 text-sm text-right font-semibold">₹{Number(item.mrp || 0).toFixed(2)}</td>
                    <td className="px-4 py-3 text-right">
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        step="0.1"
                        value={item.discount_percent === 0 ? '' : item.discount_percent}
                        onChange={(e) => updateDiscount(item.tempId, e.target.value, true)}
                        className="w-16 px-2 py-1 text-sm text-right ml-auto"
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Input
                        type="number"
                        min="0"
                        max={item.mrp}
                        step="0.01"
                        value={item.discount === 0 ? '' : item.discount}
                        onChange={(e) => updateDiscount(item.tempId, e.target.value, false)}
                        className="w-20 px-2 py-1 text-sm text-right ml-auto"
                      />
                    </td>
                    <td className="px-4 py-3 text-sm text-right text-emerald-700 font-semibold">{reverseGst.gstPercentage}%</td>
                    <td className="px-4 py-3 text-sm text-right font-bold text-emerald-700">
                      <div>₹{Number(mrpAfterDiscount || 0).toFixed(2)}</div>
                      {totals && (totals.useVoucher || totals.special_discount > 0 || (Number(totals.loyalty_redemption_amount) || 0) > 0) && (
                        <div className="text-[10px] text-orange-600 font-medium">Effective Price</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <select
                        value={item.salesman_id || ''}
                        onChange={(e) => {
                          setItems(items.map(it => 
                            it.tempId === item.tempId 
                              ? { ...it, salesman_id: e.target.value }
                              : it
                          ));
                        }}
                        className={`w-full px-2 py-1 border rounded text-xs bg-white ${item.booking_id ? 'border-blue-300 ring-1 ring-blue-100' : ''}`}
                      >
                        <option value="">Select</option>
                        {salesmen.map(s => (
                          <option key={s.id} value={s.id}>{s.salesman_code}</option>
                        ))}
                      </select>
                      {item.booking_id && (
                        <span className="text-[10px] text-blue-800 mt-1 font-bold uppercase tracking-tight block">Booked Item</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <input
                        type="checkbox"
                        checked={item.delivered}
                        onChange={() => toggleItemDelivery(item.tempId)}
                        className="w-5 h-5 text-emerald-600 border-gray-300 rounded focus:ring-emerald-500 cursor-pointer"
                      />
                    </td>
                    <td className="px-4 py-3 text-center">
                      <input
                        type="checkbox"
                        checked={item.on_approval}
                        onChange={() => toggleItemApproval(item.tempId)}
                        className="w-5 h-5 text-purple-600 border-gray-300 rounded focus:ring-purple-500 cursor-pointer"
                      />
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Button
                        onClick={() => removeItem(item.tempId)}
                        variant="ghost"
                        className="text-red-600 hover:text-red-800 p-1"
                      >
                        <Trash2 className="w-5 h-5" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {items.length === 0 && (
            <div className="py-12 text-center text-gray-500 bg-gray-50">
              <Scan className="w-16 h-16 mx-auto mb-4 text-gray-300" />
              <p className="text-lg">No items added yet</p>
              <p className="text-sm">Scan 8-digit barcode code to add items</p>
            </div>
          )}
        </div>

        {/* Voucher Section */}
        <div className="bg-purple-50 p-4 border-2 border-purple-200 rounded-lg mb-6 flex flex-col md:flex-row items-end gap-4">
          <div className="flex-1">
            <Label className="mb-2 block text-purple-700 font-bold">Have a Voucher Code?</Label>
            <div className="relative">
              <Ticket className="absolute left-3 top-3 w-5 h-5 text-purple-400" />
              <Input
                type="text"
                value={voucherCode}
                onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
                placeholder="Enter voucher code (e.g. OPN0001)"
                className="pl-10 border-purple-300 focus:ring-purple-500 uppercase font-mono"
                disabled={!!appliedVoucher}
              />
            </div>
          </div>
          <div className="flex gap-2">
            {!appliedVoucher ? (
              <Button
                onClick={handleApplyVoucher}
                disabled={isValidatingVoucher || !voucherCode.trim()}
                className="bg-purple-600 hover:bg-purple-700 text-white shadow-md px-6"
              >
                {isValidatingVoucher ? 'Applying...' : 'Apply Voucher'}
              </Button>
            ) : (
              <Button
                onClick={removeVoucher}
                variant="destructive"
                className="shadow-md px-6"
              >
                Remove
              </Button>
            )}
          </div>
          {appliedVoucher && (
            <div className="bg-green-100 border-2 border-green-300 text-green-700 px-4 py-2 rounded-lg font-bold flex-1 flex items-center gap-2">
              <span className="flex-1">✓ Applied: {appliedVoucher.discount_master?.discount_name}</span>
              <span className="bg-green-600 text-white px-2 py-0.5 rounded text-xs whitespace-nowrap">
                {appliedVoucher.discount_master?.discount_type === 'percentage' 
                  ? `${appliedVoucher.discount_master?.discount_value}% OFF`
                  : `₹${appliedVoucher.discount_master?.discount_value} OFF`}
              </span>
            </div>
          )}
        </div>

        {/* Credit Coupon Section */}
        <div className="bg-blue-50 p-4 border-2 border-blue-200 rounded-lg mb-6 flex flex-col md:flex-row items-end gap-4">
          <div className="flex-1">
            <Label className="mb-2 block text-blue-700 font-bold">Have a Credit Coupon?</Label>
            <div className="relative">
              <DollarSign className="absolute left-3 top-3 w-5 h-5 text-blue-400" />
              <Input
                type="text"
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                placeholder="Enter coupon code (e.g. CC2026000001)"
                className="pl-10 border-blue-300 focus:ring-blue-500 uppercase font-mono"
                disabled={!!appliedCoupon}
              />
            </div>
          </div>
          <div className="flex gap-2">
            {!appliedCoupon ? (
              <Button
                onClick={handleApplyCoupon}
                disabled={isValidatingCoupon || !couponCode.trim()}
                className="bg-blue-600 hover:bg-blue-700 text-white shadow-md px-6"
              >
                {isValidatingCoupon ? 'Applying...' : 'Apply Coupon'}
              </Button>
            ) : (
              <Button
                onClick={removeCoupon}
                variant="destructive"
                className="shadow-md px-6"
              >
                Remove
              </Button>
            )}
          </div>
          {appliedCoupon && (
            <div className="bg-green-100 border-2 border-green-300 text-green-700 px-4 py-2 rounded-lg font-bold flex-1 flex items-center gap-2">
              <span className="flex-1">✓ Applied Credit:</span>
              <span className="bg-blue-600 text-white px-3 py-1 rounded text-lg whitespace-nowrap">
                ₹{Number(paymentModes.find(p => p.mode === 'Credit Coupon')?.amount || (editInvoiceId ? qInvoiceData?.coupon_amount : 0) || 0).toFixed(2)}
              </span>
            </div>
          )}
        </div>

        {/* Loyalty Redemption Section */}
        {customerLoyaltyBalance > 0 && (
          <div className="bg-orange-50 p-4 border-2 border-orange-200 rounded-lg mb-6 flex flex-col md:flex-row items-end gap-4 shadow-sm">
            <div className="flex-1">
              <Label className="mb-2 block text-orange-700 font-bold">Use Loyalty Points</Label>
              <div className="flex items-center gap-3">
                <div className="bg-white border-2 border-orange-200 px-4 py-2 rounded-lg text-sm">
                  Available: <span className="font-bold text-orange-600">{customerLoyaltyBalance} Points</span> 
                  <span className="text-gray-500 ml-2">(= ₹{(customerLoyaltyBalance * (loyaltyConfig?.redemption_value_per_point || 1)).toFixed(2)})</span>
                </div>
                <div className="flex-1">
                  <Input
                    type="number"
                    value={redemptionPoints === 0 || redemptionPoints === '0' || redemptionPoints === '' ? '' : redemptionPoints}
                    onChange={(e) => {
                      const inputVal = e.target.value;
                      if (inputVal === '') {
                        setRedemptionPoints('');
                        return;
                      }
                      const val = Math.min(Number(inputVal), customerLoyaltyBalance);
                      setRedemptionPoints(val);
                    }}
                    placeholder="Points to redeem"
                    className="border-orange-300 focus:ring-orange-500"
                  />
                </div>
              </div>
            </div>
            {Number(redemptionPoints) > 0 && (
              <div className="bg-orange-600 text-white px-4 py-2 rounded-lg font-bold">
                - ₹{(Number(redemptionPoints) * (loyaltyConfig?.redemption_value_per_point || 1)).toFixed(2)}
              </div>
            )}
            <Button
              variant="outline"
              onClick={() => setRedemptionPoints('')}
              className="border-orange-300 text-orange-700 hover:bg-orange-100"
            >
              Clear
            </Button>
          </div>
        )}

        {/* Additional Charges Section */}
        <div className="bg-emerald-50 p-4 border-2 border-emerald-200 rounded-lg mb-6">
          <div className="flex items-center gap-2 mb-3">
            <Plus className="w-5 h-5 text-emerald-600" />
            <h3 className="font-bold text-emerald-800">Additional Charges (Shipping/Labour/Stitching etc.)</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            <div>
              <Label className="mb-1 block text-xs font-bold text-emerald-700 uppercase italic">1. Total (Incl. GST)</Label>
              <Input
                type="number"
                value={additionalCharges.total || ''}
                onChange={(e) => handleAdditionalChargesChange('total', e.target.value)}
                placeholder="0.00"
                className="border-emerald-500 focus:ring-emerald-600 font-black text-emerald-800 bg-emerald-50 h-12 text-lg"
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs font-bold text-emerald-700 uppercase">2. GST %</Label>
              <select
                value={additionalCharges.gstRate}
                onChange={(e) => handleAdditionalChargesChange('gstRate', e.target.value)}
                className="w-full h-12 px-3 py-2 border-2 border-emerald-300 rounded-md focus:ring-emerald-500 bg-white font-bold"
              >
                <option value="18">18%</option>
                <option value="12">12%</option>
                <option value="5">5%</option>
                <option value="28">28%</option>
                <option value="0">0%</option>
              </select>
            </div>
            <div>
              <Label className="mb-1 block text-xs font-bold text-gray-500 uppercase">3. GST Amount</Label>
              <Input
                type="number"
                value={additionalCharges.gstAmount || ''}
                readOnly
                className="bg-gray-100 border-gray-200 text-gray-500 cursor-not-allowed font-bold h-12"
                placeholder="0.00"
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs font-bold text-gray-500 uppercase">4. Taxable Amount (Base)</Label>
              <Input
                type="number"
                value={additionalCharges.amount || ''}
                onChange={(e) => handleAdditionalChargesChange('amount', e.target.value)}
                placeholder="0.00"
                className="bg-gray-50 border-gray-300 text-gray-600 font-bold h-12"
              />
            </div>
          </div>
          <p className="text-[11px] text-emerald-700 mt-2 italic font-bold">
            * Pro-Tip: Enter the "Total" first. We will automatically calculate the Taxable Base and GST for you!
          </p>
        </div>

        {totals && (
          <div className="bg-gradient-to-br from-emerald-50 to-teal-50 p-6 rounded-lg border-2 border-emerald-200 shadow-md shadow-emerald-950/10">
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4 mb-6 items-end border-b border-emerald-200 pb-6">
              <div>
                <p className="text-sm text-gray-600 font-medium">Total MRP</p>
                <p className="text-lg font-bold text-gray-800">₹{Number(totals.totalMrp || 0).toFixed(2)}</p>
              </div>
              <div>
                <p className="text-sm text-gray-600 font-medium">Total Discount</p>
                <p className="text-lg font-bold text-orange-600 border-b border-orange-100">-₹{Math.max(Number(totals.totalDiscount || 0), Number(totals.voucherDiscount || 0)).toFixed(2)}</p>
                {Number(totals.voucherDiscount || 0) > Number(totals.totalDiscount || 0) && (
                  <p className="text-[10px] text-purple-600 font-bold uppercase tracking-tight mt-1">Voucher Applied</p>
                )}
              </div>
              {Number(totals.couponAmount || 0) > 0 && (
                <div>
                  <p className="text-sm text-blue-600 font-bold uppercase text-[10px]">Credit Coupon</p>
                  <p className="text-lg font-bold text-blue-600">-₹{Number(totals.couponAmount).toFixed(2)}</p>
                </div>
              )}
              {Number(additionalCharges?.total || 0) > 0 && (
                <div>
                  <p className="text-sm text-emerald-600 font-bold uppercase text-[10px]">Addl. Charges</p>
                  <p className="text-lg font-bold text-emerald-600">+₹{Number(additionalCharges.total).toFixed(2)}</p>
                </div>
              )}
              <div>
                <p className="text-sm text-gray-600 font-medium">Taxable Value</p>
                <p className="text-lg font-bold text-gray-800">₹{Number(totals.taxableValue || 0).toFixed(2)}</p>
              </div>
              <div>
                <p className="text-sm text-gray-600 font-medium">Total GST</p>
                <p className="text-lg font-bold text-gray-800">₹{Number(totals.totalGst || 0).toFixed(2)}</p>
              </div>
              <div>
                <p className="text-sm text-blue-600 font-bold uppercase text-[10px]">Special Discount</p>
                <div className="flex items-center gap-1 mt-1">
                  <span className="text-blue-600 font-bold">₹</span>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={specialDiscount === 0 ? '' : specialDiscount}
                    onChange={(e) => setSpecialDiscount(e.target.value)}
                    className="w-24 h-8 px-2 py-0.5 text-sm font-bold border-blue-300 focus:ring-blue-500 text-blue-700 bg-white"
                    placeholder="0.00"
                  />
                </div>
              </div>
              <div className="lg:border-l lg:pl-4 border-emerald-200">
                <p className="text-sm text-emerald-800 font-bold uppercase text-[10px]">Net Payable</p>
                <p className="text-2xl font-black text-emerald-700">₹{Math.max(0, totals.netPayable - (parseFloat(amountPaid || '0') || 0)).toFixed(2)}</p>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              <div>
                <Label className="mb-2 block">
                  Amount Paid <span className="text-red-500">*</span>
                </Label>
                <Input
                  type="number"
                  min="0"
                  max={isNaN(totals.netPayable) ? undefined : totals.netPayable}
                  step="0.01"
                  value={amountPaid === '0' || amountPaid === '0.00' ? '' : (amountPaid ?? '')}
                  onChange={(e) => {
                    const val = e.target.value;
                    setAmountPaid(val);
                    // Update the first payment mode (usually Cash) to reflect this manual entry
                    // unless it's an auto-calculated mode
                    setPaymentModes(prev => {
                      const newModes = [...prev];
                      if (newModes.length > 0 && (newModes[0].mode === 'Cash' || newModes[0].mode === 'Card' || newModes[0].mode === 'UPI' || newModes[0].mode === 'Bank Transfer')) {
                        newModes[0].amount = parseFloat(val) || 0;
                      }
                      return newModes;
                    });
                  }}
                  className="w-full text-lg font-semibold bg-gray-50 cursor-not-allowed"
                  placeholder="Enter amount paid"
                  readOnly // Force breakdown as source of truth, or could keep editable if we want to sync first mode
                />
                <p className="mt-1 text-xs text-gray-500 italic">
                  * Total from payment breakdown below. Edit breakdown to change cash/card amounts.
                </p>
                {totals.expectedAmount > 0 && items.some(item => !item.delivered) && (
                  <p className="mt-1 text-sm font-bold text-emerald-600 animate-pulse">
                    Expected Amount: ₹{totals.expectedAmount.toFixed(2)}
                  </p>
                )}
              </div>
              <div>
                <Label className="mb-2 block">Amount Pending</Label>
                <div className={`w-full px-4 py-2 border-2 rounded-lg text-lg font-bold ${
                  totals.netPayable - (parseFloat(amountPaid) || 0) > 0
                    ? 'bg-red-50 border-red-300 text-red-700'
                    : 'bg-green-50 border-green-300 text-green-700'
                }`}>
                  ₹{Number(Math.max(0, totals.balanceDue - (parseFloat(amountPaid || '0') || 0) + (totals.couponAmount || 0))).toFixed(2)}
                </div>
              </div>
            </div>

            {items.some(item => !item.delivered) && (
              <div className="mb-4 p-4 bg-orange-50 border-2 border-orange-200 rounded-lg">
                <Label className="mb-2 block">
                  Expected Delivery Date (for items not delivered immediately)
                </Label>
                <Input
                  type="date"
                  value={expectedDeliveryDate}
                  onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                  min={new Date().toISOString().split('T')[0]}
                  className="w-64 border-orange-300"
                  placeholder="Select expected delivery date"
                />
                <p className="mt-1 text-xs text-orange-600">
                  {items.filter(item => !item.delivered).length} item(s) marked for later delivery
                </p>
              </div>
            )}

            <div className="mt-6 mb-6 p-4 bg-white/50 border-2 border-emerald-100 rounded-lg">
              <div className="flex items-center justify-between mb-3">
                <Label className="text-emerald-800 font-bold flex items-center">
                  <DollarSign className="w-4 h-4 mr-1" />
                  Payment Breakdown
                </Label>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={addPaymentMode}
                  className="h-8 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                >
                  <Plus className="w-4 h-4 mr-1" />
                  Add Mode
                </Button>
              </div>
               {/* Wallet Section */}
          {walletData && (walletData.coupons?.length > 0 || walletData.advances?.length > 0) && (
            <div className="mb-6 p-4 border-2 border-amber-200 bg-amber-50/50 rounded-lg">
              <div className="flex items-center gap-2 mb-3">
                <DollarSign className="w-5 h-5 text-amber-600" />
                <h3 className="font-bold text-amber-800">Customer Wallet Credits</h3>
                <span className="text-xs bg-amber-200 text-amber-800 px-2 py-0.5 rounded-full">
                  Total Available: ₹{walletData.totalBalance.toLocaleString('en-IN')}
                </span>
                {isLoadingWallet && (
                  <span className="text-xs text-amber-700 font-semibold">
                    Loading...
                  </span>
                )}
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Coupons */}
                {walletData.coupons?.filter((c: any) => !paymentModes.some(pm => pm.mode === 'Credit Coupon' && pm.reference === c.coupon_no)).length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-amber-700 uppercase tracking-wider">Credit Coupons</p>
                    <div className="flex flex-wrap gap-2">
                      {walletData.coupons
                        .filter((c: any) => !paymentModes.some(pm => pm.mode === 'Credit Coupon' && pm.reference === c.coupon_no))
                        .map((c: any) => (
                        <div 
                          key={c.id}
                          className="flex flex-col p-2 bg-white border border-amber-200 rounded shadow-sm hover:border-amber-400 cursor-pointer transition-colors"
                          onClick={() => applyWalletItem(c)}
                        >
                          <span className="text-xs font-mono font-bold text-amber-800">{c.coupon_no}</span>
                          <span className="text-sm font-bold">₹{c.amount.toLocaleString('en-IN')}</span>
                          <span className="text-[10px] text-gray-500">{(c.created_at) ? new Date(c.created_at).toLocaleDateString() : 'N/A'}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Advances */}
                {walletData.advances?.filter((a: any) => !paymentModes.some(pm => pm.mode === 'Order Advance' && pm.reference === (a.receipt_number || a.id))).length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-amber-700 uppercase tracking-wider">Order Advances</p>
                    <div className="flex flex-wrap gap-2">
                      {walletData.advances
                        .filter((a: any) => !paymentModes.some(pm => pm.mode === 'Order Advance' && pm.reference === (a.receipt_number || a.id)))
                        .map((a: any) => (
                        <div 
                          key={a.id}
                          className="flex flex-col p-2 bg-white border border-amber-200 rounded shadow-sm hover:border-amber-400 cursor-pointer transition-colors"
                          onClick={() => applyWalletItem(a)}
                        >
                          <span className="text-xs font-mono font-bold text-amber-800">{a.receipt_number || `ADV-${String(a.id).slice(0, 8)}`}</span>
                          <span className="text-xs text-gray-600">Order: {a.order_number}</span>
                          <span className="text-sm font-bold">₹{a.amount.toLocaleString('en-IN')}</span>
                          <span className="text-[10px] text-gray-500">{(a.created_at) ? new Date(a.created_at).toLocaleDateString() : 'N/A'}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <p className="text-[10px] text-amber-600 mt-2 italic">
                * Click on a credit item to apply it to this invoice.
              </p>
            </div>
          )}

              <div className="space-y-3">
                {paymentModes.map((row, index) => (
                  <div key={index} className="flex flex-wrap md:flex-nowrap items-end gap-3 bg-white p-3 rounded-lg border border-emerald-100 shadow-sm">
                    <div className="flex-1 min-w-[120px]">
                      <Label className="text-[10px] uppercase text-gray-500 mb-1 block">Mode</Label>
                      <select
                        value={row.mode}
                        onChange={(e) => updatePaymentMode(index, 'mode', e.target.value)}
                        className="w-full h-9 text-sm border-gray-300 rounded-md focus:ring-emerald-500"
                      >
                        <option value="Cash">Cash</option>
                        <option value="Card">Card</option>
                        <option value="UPI">UPI</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                        <option value="Exchange">Exchange</option>
                        <option value="Credit">Credit</option>
                        <option value="Approval">Approval</option>
                        <option value="Credit Coupon">Credit Coupon</option>
                        <option value="Order Advance">Order Advance</option>
                      </select>
                    </div>
                    <div className="w-32">
                      <Label className="text-[10px] uppercase text-gray-500 mb-1 block">Amount</Label>
                      <Input
                        type="number"
                        value={row.amount || ''}
                        onChange={(e) => updatePaymentMode(index, 'amount', e.target.value === '' ? 0 : parseFloat(e.target.value))}
                        className="h-9 text-sm font-bold text-emerald-700"
                        placeholder="0.00"
                      />
                    </div>
                    <div className="flex-1 min-w-[150px]">
                      <Label className="text-[10px] uppercase text-gray-500 mb-1 block">Reference/Notes</Label>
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
                        onClick={() => removePaymentMode(index)}
                        className="p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors mb-0.5"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex gap-4">
              <select
                value={gstType}
                onChange={(e) => setGstType(e.target.value as GSTTransactionType)}
                className="px-4 py-2 border-2 border-emerald-200 rounded-lg focus:ring-2 focus:ring-emerald-500 bg-white"
                title="Select GST Type: CGST+SGST for same state, IGST for different state"
              >
                <option value="CGST_SGST">CGST + SGST</option>
                <option value="IGST">IGST</option>
              </select>

              <Button
                onClick={generateInvoice}
                disabled={loading || items.length === 0}
                className="flex-1 py-3 flex items-center justify-center shadow-lg font-bold text-lg"
              >
                {loading ? (
                  editInvoiceId ? 'Updating Invoice...' : 'Generating Invoice...'
                ) : (
                  <>
                    <Save className="w-5 h-5 mr-2" />
                    {editInvoiceId ? 'Update Invoice' : 'Generate Invoice'}
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
        </CardContent>
      </Card>

      {showManualSelect && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-6xl w-full max-h-[80vh] overflow-hidden flex flex-col">
            <div className="bg-gradient-to-r from-purple-600 to-indigo-600 p-6 flex items-center justify-between">
              <h3 className="text-2xl font-bold text-white">Select Item (Use 8-Digit Code)</h3>
              <button
                onClick={() => {
                  setShowManualSelect(false);
                  setSearchQuery('');
                }}
                className="p-2 hover:bg-white/20 rounded-lg transition text-white"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="p-6">
              <div className="relative">
                <Input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSearchQuery(val);
                    if (searchTimeout) clearTimeout(searchTimeout);
                    if (val.length >= 1) {
                      setSearchTimeout(setTimeout(() => loadAvailableItems(val), 200));
                    }
                  }}
                  placeholder="Search by 8-digit code, design no, or product name..."
                  className="w-full mb-4"
                  autoFocus
                />
                {isSearching && (
                  <div className="absolute right-3 top-2.5">
                    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-purple-600"></div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 pb-6">
              <table className="w-full">
                <thead className="bg-gradient-to-r from-gray-100 to-gray-200 sticky top-0">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">8-Digit Code</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Design</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Product</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Color</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Size</th>
                    <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Available</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">MRP</th>
                    <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-gray-200">
                  {availableItems
                    .slice(0, 100)
                    .map((item) => (
                      <tr key={item.barcode_8digit} className="hover:bg-purple-50 transition-colors">
                        <td className="px-4 py-3">
                          <span className="bg-gradient-to-r from-purple-600 to-indigo-600 text-white px-2 py-1 rounded font-bold text-sm">
                            {item.barcode_8digit}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm font-medium">{item.design_no}</td>
                        <td className="px-4 py-3 text-sm">{item.product_group_name}</td>
                        <td className="px-4 py-3 text-sm">{item.color_name}</td>
                        <td className="px-4 py-3 text-sm">{item.size_name}</td>
                        <td className="px-4 py-3 text-center">
                          <span className="bg-emerald-100 text-emerald-800 px-2 py-1 rounded font-semibold text-sm">
                            {item.available_quantity}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-right font-semibold">₹{Number(item.mrp || 0).toFixed(2)}</td>
                        <td className="px-4 py-3 text-center">
                          <Button
                            onClick={() => addManualItem(item)}
                            className="px-4 py-1 text-sm font-semibold shadow-md"
                          >
                            Add
                          </Button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {availableItems.length === 0 && !isSearching && searchQuery.length >= 1 && (
                <div className="text-center py-12 text-gray-500">
                  <Search className="w-16 h-16 mx-auto mb-4 text-gray-300" />
                  <p>No items found matching your search</p>
                </div>
              )}
              {(searchQuery.length < 1 && availableItems.length === 0 && !isSearching) && (
                <div className="text-center py-12 text-gray-500">
                  <Search className="w-16 h-16 mx-auto mb-4 text-gray-300" />
                  <p>Type to search items</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showCustomerPrompt && (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
            {/* Header */}
            <div className="bg-gradient-to-r from-orange-500 to-red-600 px-6 py-5">
              <h3 className="text-2xl font-bold text-white">🆕 New Customer</h3>
              <p className="text-orange-100 text-sm mt-1">Mobile: <strong>{customerMobile}</strong> — Not found. Add details below.</p>
            </div>

            {/* Form body */}
            <div className="p-6 space-y-4 max-h-[65vh] overflow-y-auto">
              {/* Name */}
              <div>
                <Label className="mb-1 block text-sm font-semibold text-gray-700">
                  Customer Name <span className="text-red-500">*</span>
                </Label>
                <Input
                  type="text"
                  value={newCustomerName}
                  onChange={(e) => setNewCustomerName(e.target.value)}
                  placeholder="Enter full name"
                  autoFocus
                  className="border-2 focus:border-orange-400"
                />
              </div>

              {/* Email */}
              <div>
                <Label className="mb-1 block text-sm font-semibold text-gray-700">Email (optional)</Label>
                <Input
                  type="email"
                  value={newCustomerEmail}
                  onChange={(e) => setNewCustomerEmail(e.target.value)}
                  placeholder="email@example.com"
                  className="border-2 focus:border-orange-400"
                />
              </div>

              {/* GSTIN */}
              <div>
                <Label className="mb-1 block text-sm font-semibold text-gray-700">GSTIN (optional)</Label>
                <Input
                  type="text"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="29AAAAA0000A1Z5"
                  className="border-2 focus:border-orange-400 font-mono"
                />
              </div>

              {/* Birthday & Anniversary side-by-side */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="mb-1 block text-sm font-semibold text-gray-700">🎂 Birthday</Label>
                  <Input
                    type="date"
                    value={newCustomerBirthday}
                    onChange={(e) => setNewCustomerBirthday(e.target.value)}
                    className="border-2 focus:border-orange-400"
                  />
                </div>
                <div>
                  <Label className="mb-1 block text-sm font-semibold text-gray-700">💑 Anniversary</Label>
                  <Input
                    type="date"
                    value={newCustomerAnniversary}
                    onChange={(e) => setNewCustomerAnniversary(e.target.value)}
                    className="border-2 focus:border-orange-400"
                  />
                </div>
              </div>

              {/* Address */}
              <div>
                <Label className="mb-1 block text-sm font-semibold text-gray-700">Address (optional)</Label>
                <textarea
                  value={newCustomerAddress}
                  onChange={(e) => setNewCustomerAddress(e.target.value)}
                  placeholder="Street, Area, City..."
                  rows={2}
                  className="w-full px-3 py-2 border-2 border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 focus:border-orange-400 resize-none"
                />
              </div>

              <p className="text-xs text-gray-400">A loyalty card number (PSH...) will be automatically assigned to this customer.</p>
            </div>

            {/* Footer actions */}
            <div className="px-6 py-4 bg-gray-50 border-t flex justify-between items-center gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setShowCustomerPrompt(false);
                  setNewCustomerName('');
                  setNewCustomerEmail('');
                  setNewCustomerBirthday('');
                  setNewCustomerAnniversary('');
                  setNewCustomerAddress('');
                  setCustomerMobile('');
                  setCustomerName('');
                }}
              >
                Cancel
              </Button>
              <div className="flex gap-2">
                <Button
                  type="button"
                  className="bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white shadow-md"
                  onClick={createNewCustomer}
                >
                  Create Customer
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Loyalty Card Print — auto-shows after creating a new customer */}
      {createdCardCustomer && (
        <LoyaltyCardPrint
          customer={createdCardCustomer}
          onClose={() => setCreatedCardCustomer(null)}
        />
      )}

      {showInvoicePDF && lastGeneratedInvoiceId && (
        <SalesInvoiceLetterheadPDF
          invoiceId={lastGeneratedInvoiceId}
          onClose={() => setShowInvoicePDF(false)}
        />
      )}

      {/* Customer Search Modal */}
      {showCustomerSearch && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <Card className="w-full max-w-lg shadow-2xl border-2 border-emerald-100">
            <CardHeader className="flex flex-row items-center justify-between border-b bg-emerald-50/50">
              <CardTitle className="text-xl flex items-center gap-2">
                <Search className="w-5 h-5 text-emerald-600" />
                Search Customer
              </CardTitle>
              <Button variant="ghost" size="icon" onClick={() => setShowCustomerSearch(false)}>
                <X className="w-5 h-5" />
              </Button>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="space-y-4">
                <div>
                  <Label className="mb-2 block">Customer Name or Mobile</Label>
                  <div className="relative">
                    <Search className="absolute left-3 top-3 text-gray-400 w-4 h-4" />
                    <Input
                      autoFocus
                      placeholder="Type at least 3 characters..."
                      value={customerSearchQuery}
                      onChange={(e) => {
                        setCustomerSearchQuery(e.target.value);
                        searchCustomers(e.target.value);
                      }}
                      className="pl-10"
                    />
                  </div>
                </div>

                <div className="max-h-60 overflow-y-auto space-y-2 border rounded-lg p-2 bg-gray-50/30">
                  {isSearchingCustomers ? (
                    <div className="py-8 text-center text-gray-500">
                      <div className="animate-spin w-6 h-6 border-2 border-emerald-600 border-t-transparent rounded-full mx-auto mb-2"></div>
                      Searching...
                    </div>
                  ) : customerSearchResults.length > 0 ? (
                    customerSearchResults.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => selectCustomer(c)}
                        className="w-full text-left p-3 hover:bg-emerald-50 rounded-lg transition-colors border border-transparent hover:border-emerald-200 flex justify-between items-center group"
                      >
                        <div>
                          <div className="font-bold text-gray-800 group-hover:text-emerald-700">{c.name}</div>
                          <div className="text-sm text-gray-500 font-mono">{c.mobile}</div>
                        </div>
                        <span className="text-xs bg-gray-100 px-2 py-1 rounded text-gray-600 group-hover:bg-emerald-100 group-hover:text-emerald-700">Select</span>
                      </button>
                    ))
                  ) : customerSearchQuery.length >= 3 ? (
                    <div className="py-8 text-center text-gray-500 italic">No customers found</div>
                  ) : (
                    <div className="py-8 text-center text-gray-400 text-sm italic">Search by name or number...</div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
