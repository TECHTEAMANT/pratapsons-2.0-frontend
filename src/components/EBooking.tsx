import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { customersApi, mastersApi, rpcApi } from '../lib/api';
import { usePermissions } from '../hooks/usePermissions';
import { scanBarcode, getAvailableBarcodes } from '../utils/barcodeScanning';
import { useBookings, useCreateBooking, useCancelBooking } from '../hooks/useEBookingHooks';
import { useCustomerByMobile } from '../hooks/useCustomerHooks';
import { Calendar, Search, X, Save, Eye, XCircle, Package, Hash, Printer } from 'lucide-react';
import EBookingSlip from './EBookingSlip';
import LoyaltyCardPrint from './LoyaltyCardPrint';

interface Booking {
  id: string;
  booking_number: string;
  customer_identity: string;
  customer_name: string;
  floor: string;
  floor_name: string;
  booking_date: string;
  booking_expiry: string | null;
  status: string;
  invoice_number: string | null;
  notes: string | null;
  salesman_name?: string;
  discount_amount?: number;
  discount_type?: 'amount' | 'percent';
  discount_given_by_name?: string;
  items: any[];
}

export default function EBooking() {
  const { data: bookings = [], isLoading: isLoadingBookings, error: bookingsError } = useBookings();
  const createBookingMutation = useCreateBooking();
  const cancelBookingMutation = useCancelBooking();

  const [expandedBookingId, setExpandedBookingId] = useState<string | null>(null);
  const [floors, setFloors] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showBookingForm, setShowBookingForm] = useState(false);
  const [showItemSelect, setShowItemSelect] = useState(false);
  const [availableItems, setAvailableItems] = useState<any[]>([]);
  const [selectedFloor, setSelectedFloor] = useState('');

  const [formData, setFormData] = useState({
    customer_identity: '',
    customer_name: '',
    barcode_8digit: '',
    floor: '',
    booking_expiry: '',
    notes: '',
    salesman_id: '',
    discount_amount: 0,
    discount_type: 'amount' as 'amount' | 'percent',
  });
  
  const [salesmen, setSalesmen] = useState<any[]>([]);

  const [showCustomerPrompt, setShowCustomerPrompt] = useState(false);
  const [bookingItems, setBookingItems] = useState<any[]>([]);
  const [showCustomerList, setShowCustomerList] = useState(false);
  const [customerSearchTerm, setCustomerSearchTerm] = useState('');
  const [allCustomers, setAllCustomers] = useState<any[]>([]);
  const customerRef = React.useRef<HTMLDivElement>(null);
  const [previousBookedAmount, setPreviousBookedAmount] = useState(0);
  const [showPrintSlip, setShowPrintSlip] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [printCardCustomer, setPrintCardCustomer] = useState<any>(null);
  const [cities, setCities] = useState<any[]>([]);

  const getItemStatusColor = (status: string) => {
    switch (status) {
      case 'invoiced': return 'bg-green-100 text-green-800 border-green-200';
      case 'cancelled': return 'bg-red-100 text-red-800 border-red-200';
      case 'booked': return 'bg-blue-100 text-blue-800 border-blue-200';
      default: return 'bg-blue-100 text-blue-800 border-blue-200';
    }
  };
  const [newCustomerFormData, setNewCustomerFormData] = useState({
    name: '',
    email: '',
    address: '',
    city: '',
    pincode: '',
    gstin: '',
    birthday: '',
    anniversary: '',
    notes: '',
    card_no: '',
  });

  // Enriched item details are now provided directly by the backend API in the booking object.
  // No more client-side sequential fetching needed.

  useEffect(() => {
    loadFloors();
    loadSalesmen();
    loadCities();

    const handleClickOutside = (event: MouseEvent) => {
      if (customerRef.current && !customerRef.current.contains(event.target as Node)) {
        setShowCustomerList(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    loadAllCustomers();
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const floorId = typeof formData.floor === 'object' ? (formData.floor as any)?.id : formData.floor;
    if (floorId) {
      setSelectedFloor(floorId);
      loadAvailableItemsByFloor(floorId);
    } else {
      setSelectedFloor('');
      setAvailableItems([]);
    }
  }, [formData.floor]);

  // Removed manual loadBookings and processInitialBookings logic

  const loadFloors = async () => {
    try {
      const { data } = await supabase
        .from('floors')
        .select('*')
        .eq('active', true)
        .order('name');
      setFloors(data || []);
    } catch (err) {
      console.error('Error loading floors:', err);
    }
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

  const loadAvailableItemsByFloor = async (floorId: string) => {
    try {
      const items = await getAvailableBarcodes({ floor: floorId });
      setAvailableItems(items);
    } catch (err) {
      console.error('Error loading available items:', err);
    }
  };

  const loadCities = async () => {
    try {
      const res = await mastersApi.getCities();
      setCities(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Error loading cities:', err);
    }
  };
  
  const loadAllCustomers = async () => {
    try {
      const { data } = await supabase
        .from('customers')
        .select('mobile, name')
        .order('name');
      setAllCustomers(data || []);
    } catch (err) {
      console.error('Error loading customers:', err);
    }
  };

  const fetchPreviousBookings = async (identity: string) => {
    if (!identity || (identity.length !== 9 && identity.length !== 10)) {
      setPreviousBookedAmount(0);
      return;
    }

    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      
      const { data, error } = await supabase
        .from('e_bookings')
        .select(`
          id,
          discount_amount,
          discount_type,
          items:e_booking_items(barcode_8digit)
        `)
        .eq('customer_identity', identity)
        .in('status', ['booked', 'invoiced'])
        .gte('created_at', today.toISOString());

      if (error) throw error;

      let totalAmount = 0;
      if (data && data.length > 0) {
        // Collect all barcodes from previous bookings
        const allBarcodes = new Set<string>();
        data.forEach((b: any) => b.items?.forEach((i: any) => allBarcodes.add(i.barcode_8digit)));

        // Fetch all barcode info in parallel
        const barcodeInfos = await Promise.all(
          Array.from(allBarcodes).map(code => scanBarcode(code))
        );
        const barcodeMap = new Map();
        barcodeInfos.forEach(info => {
          if (info) barcodeMap.set(info.barcode_8digit, info);
        });

        for (const booking of data) {
          const rawItems = booking.items || [];
          let bookingMrp = 0;
          for (const item of rawItems) {
            const itemInfo = barcodeMap.get(item.barcode_8digit);
            if (itemInfo) {
              bookingMrp += Number(itemInfo.mrp);
            }
          }

          const discount = Number(booking.discount_amount) || 0;
          const discountVal = booking.discount_type === 'percent' 
            ? (bookingMrp * discount) / 100 
            : discount;
          
          totalAmount += (bookingMrp - discountVal);
        }
      }
      setPreviousBookedAmount(totalAmount);
    } catch (err) {
      console.error('Error fetching previous bookings:', err);
    }
  };

  const { data: customerData, isFetching: isFetchingCustomer } = useCustomerByMobile(formData.customer_identity.length === 10 ? formData.customer_identity : '');

  useEffect(() => {
    if (customerData) {
      setFormData(prev => ({ ...prev, customer_name: customerData.name }));
      setCustomerSearchTerm(customerData.name);
      setShowCustomerPrompt(false); // Close prompt if customer is found
      setError('');
    } else if (formData.customer_identity.length === 10 && !formData.customer_identity.startsWith('0') && !isFetchingCustomer) {
      // Only show prompt if 10 digits entered, NOT found, AND search is finished
      setShowCustomerPrompt(true);
    }
  }, [customerData, formData.customer_identity, isFetchingCustomer]);

  const checkCustomerExists = async (_mobile: string) => {
    // Handled by useCustomerByMobile hook now
  };

  const generateRandomIdentity = async () => {
    let identity = '';
    let exists = true;
    let attempts = 0;
    const maxAttempts = 10;

    while (exists && attempts < maxAttempts) {
      attempts++;
      identity = '0' + Math.floor(100000000 + Math.random() * 900000000).toString(); // 10 digits starting with 0
      const { data, error } = await supabase
        .from('customers')
        .select('mobile')
        .eq('mobile', identity)
        .maybeSingle();
      
      if (!data || error) {
        exists = false;
      }
    }

    if (exists) {
      setError('Could not generate unique customer ID. Please try again.');
      return;
    }

    setFormData(prev => ({ ...prev, customer_identity: identity }));
    setShowCustomerPrompt(true);
    setError('');
  };

  const createNewCustomer = async () => {
    if (!newCustomerFormData.name.trim()) {
      setError('Please enter customer name');
      return;
    }

    try {
      const payload = {
        mobile: formData.customer_identity,
        ...newCustomerFormData,
        status: 'active',
      };
      // Normalize empty dates to undefined/null
      if (payload.birthday === '') payload.birthday = undefined as any;
      if (payload.anniversary === '') payload.anniversary = undefined as any;

      const res = await customersApi.create(payload);

      if (!res.success) throw new Error(res.message || 'Failed to create customer');

      setFormData(prev => ({ ...prev, customer_name: newCustomerFormData.name.trim() }));
      setShowCustomerPrompt(false);
      setNewCustomerFormData({
        name: '',
        email: '',
        address: '',
        city: '',
        pincode: '',
        gstin: '',
        birthday: '',
        anniversary: '',
        notes: '',
        card_no: '',
      });
      setSuccess('New customer created successfully');
      
      if (res.data) {
        setPrintCardCustomer(res.data);
      }

      setTimeout(() => setSuccess(''), 2000);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleScanBarcode = async (code: string) => {
    try {
      if (bookingItems.some(item => item.barcode_8digit === code)) {
        if (!confirm(`Item with barcode ${code} is already in the list. Do you want to add it again?`)) {
          setFormData(prev => ({ ...prev, barcode_8digit: '' }));
          return;
        }
      }

      const itemInfo = await scanBarcode(code);
      if (!itemInfo) {
        setError('Item not found');
        return;
      }

      if (itemInfo.available_quantity <= 0) {
        setError('Item is out of stock');
        return;
      }

      setBookingItems([...bookingItems, { 
        ...itemInfo, 
        salesman_id: formData.salesman_id,
        salesman_name: salesmen.find(s => s.id === formData.salesman_id)?.name
      }]);
      setFormData({
        ...formData,
        barcode_8digit: '',
        floor: itemInfo.floor || formData.floor,
      });
      setError('');
      setSuccess('Item added to list!');
      setTimeout(() => setSuccess(''), 2000);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const removeBookingItem = (barcode: string) => {
    setBookingItems(bookingItems.filter(item => item.barcode_8digit !== barcode));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!formData.customer_identity) {
      setError('Please enter customer identity (mobile or random ID)');
      return;
    }

    if (bookingItems.length === 0) {
      setError('Please add at least one item');
      return;
    }

    try {
      const { data: userData } = await supabase.auth.getUser();
      const { data: userRecord } = await supabase
        .from('users')
        .select('id')
        .eq('auth_user_id', userData?.user?.id)
        .maybeSingle();

      let bookingNumber = undefined;
      try {
        const res = await rpcApi.call('generate_booking_number');
        if (res.success && res.data) bookingNumber = res.data;
      } catch (e) {
        console.warn('Failed to generate robust booking number:', e);
      }

      const bookingData = {
        booking_number: bookingNumber,
        customer_identity: formData.customer_identity,
        floor: formData.floor || (typeof bookingItems[0].floor === 'object' ? bookingItems[0].floor.id : bookingItems[0].floor),
        booking_expiry: formData.booking_expiry || null,
        notes: formData.notes || null,
        salesman_id: formData.salesman_id || null,
        discount_amount: formData.discount_amount || 0,
        discount_type: formData.discount_type,
        discount_given_by: formData.discount_amount > 0 ? userRecord?.id : null,
        created_by: userRecord?.id || null,
        items: bookingItems.map(item => ({
          barcode_8digit: item.barcode_8digit,
          salesman_id: item.salesman_id
        }))
      };

      await createBookingMutation.mutateAsync(bookingData);
      
      setSuccess(`Consolidated booking created successfully!`);
      setShowBookingForm(false);
      resetForm();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      setError(err.message || 'Failed to create bookings');
    }
  };

  const handleCancelBooking = async (id: string) => {
    if (!confirm('Are you sure you want to cancel this booking?')) return;

    try {
      await cancelBookingMutation.mutateAsync(id);
      setSuccess('Booking cancelled successfully');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const resetForm = () => {
    const today = new Date();
    today.setHours(23, 59, 0, 0);
    const defaultExpiry = today.toISOString().slice(0, 16);

    setFormData({
      customer_identity: '',
      customer_name: '',
      barcode_8digit: '',
      floor: '',
      booking_expiry: defaultExpiry,
      notes: '',
      salesman_id: '',
      discount_amount: 0,
      discount_type: 'amount',
    });
    setShowCustomerPrompt(false);
    setNewCustomerFormData({
      name: '',
      email: '',
      address: '',
      city: '',
      pincode: '',
      gstin: '',
      birthday: '',
      anniversary: '',
      notes: '',
      card_no: '',
    });
    setBookingItems([]);
    setPreviousBookedAmount(0);
    setCustomerSearchTerm('');
  };

  const handlePrint = (booking: Booking) => {
    setSelectedBookingId(booking.id);
    setShowPrintSlip(true);
  };

  const filteredBookings = bookings.filter((booking: any) => {
    const query = searchQuery.toLowerCase();
    const matchesCustomer = 
      booking.booking_number?.toLowerCase().includes(query) ||
      booking.customer_identity?.includes(query) ||
      booking.customer_name?.toLowerCase().includes(query);
    
    const matchesItem = booking.items?.some((item: any) => {
      const code = item.barcode_8digit?.toLowerCase() || '';
      const designNo = item.design_no?.toLowerCase() || '';
      return code.includes(query) || designNo.includes(query);
    });

    return matchesCustomer || matchesItem;
  });

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'booked': return 'bg-blue-100 text-blue-800';
      case 'invoiced': return 'bg-green-100 text-green-800';
      case 'cancelled': return 'bg-red-100 text-red-800';
      case 'expired': return 'bg-orange-100 text-orange-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const getEffectiveStatus = (booking: Booking) => {
    // Client-side expiry check: if status is still 'booked' but expiry has passed
    if (
      booking.status === 'booked' &&
      booking.booking_expiry &&
      new Date(booking.booking_expiry) < new Date()
    ) {
      return 'expired';
    }
    return booking.status;
  };

  const { roleName } = usePermissions();
  const isSubAdmin = roleName === 'Sub-Admin' || roleName === 'Admin';

  return (
    <div className="max-w-7xl mx-auto">
      <div className="bg-white rounded-xl shadow-lg p-6">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center">
            <Calendar className="w-8 h-8 text-blue-600 mr-3" />
            <div>
              <h2 className="text-3xl font-bold text-gray-800">E-Booking</h2>
              <p className="text-sm text-gray-600">Floor-wise item booking for customers</p>
            </div>
          </div>
          <button
            onClick={() => {
              resetForm();
              setShowBookingForm(true);
            }}
            className="px-4 py-2 bg-gradient-to-r from-blue-600 to-cyan-600 text-white rounded-lg hover:from-blue-700 hover:to-cyan-700 flex items-center shadow-md"
          >
            <Calendar className="w-5 h-5 mr-2" />
            New Booking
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

        <div className="mb-6">
          <div className="relative">
            <Search className="absolute left-3 top-3 text-gray-400 w-5 h-5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by booking number, customer, identity, or barcode..."
              className="w-full pl-10 pr-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
        </div>

        {isLoadingBookings && (
          <div className="flex flex-col items-center justify-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
            <p className="mt-4 text-gray-600 font-medium">Loading bookings...</p>
          </div>
        )}

        {bookingsError && (
          <div className="bg-red-50 border-2 border-red-200 text-red-700 p-6 rounded-xl text-center">
            <XCircle className="w-12 h-12 mx-auto mb-4 text-red-500" />
            <p className="text-lg font-bold">Failed to load bookings</p>
            <p className="text-sm opacity-80">{(bookingsError as any).message || 'An unexpected error occurred'}</p>
          </div>
        )}

        {!isLoadingBookings && !bookingsError && (
          <div className="overflow-x-auto">
          <table className="w-full border-2 border-gray-200">
            <thead className="bg-gradient-to-r from-blue-100 to-cyan-100">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Booking #</th>
                <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Customer</th>
                <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Booking Items</th>
                <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Discount</th>
                <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Floor</th>
                <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Date</th>
                <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Status</th>
                <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y-2 divide-gray-200">
              {filteredBookings.map((booking: Booking) => (
                <React.Fragment key={booking.id}>
                <tr className={`hover:bg-blue-50/50 transition-colors ${expandedBookingId === booking.id ? 'bg-blue-50 border-l-4 border-blue-500' : ''}`}>
                  <td className="px-4 py-3 font-semibold">{booking.booking_number}</td>
                  <td className="px-4 py-3">
                    <div>
                      <div className="font-semibold">{booking.customer_name}</div>
                      <div className="text-xs text-gray-600">{booking.customer_identity}</div>
                      {booking.salesman_name && (
                        <div className="text-[10px] text-blue-600 mt-0.5 font-medium">Salesman: {booking.salesman_name}</div>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="space-y-3">
                      {booking.items?.map((item: any, idx: number) => (
                        <div key={idx} className="flex flex-col border-b border-gray-100 pb-2 last:border-0">
                          <div className="flex items-start gap-3">
                            <span className="bg-gradient-to-r from-purple-600 to-indigo-600 text-white px-2 py-1 rounded font-mono font-semibold text-xs whitespace-nowrap">
                              {item.barcode_8digit}
                            </span>
                            {item.design_no ? (
                              <div className="text-xs">
                                <div className="font-semibold text-gray-800">{item.design_no}</div>
                                <div className="text-gray-500">
                                  {item.product_group} • {item.color}
                                </div>
                                <div className="text-emerald-600 font-semibold">
                                  ₹{item.mrp}
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-red-500 font-medium">Item Not Found</span>
                            )}
                          </div>
                          {item.salesman && (
                            <div className="text-[10px] text-blue-600 mt-1 font-medium bg-blue-50 px-2 py-0.5 rounded w-fit">
                              Salesman: {item.salesman.name} ({item.salesman.salesman_code})
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {booking.discount_amount && booking.discount_amount > 0 ? (
                      <div>
                        <div className="font-semibold text-red-600">
                          {booking.discount_type === 'percent' ? `${booking.discount_amount}%` : `₹${booking.discount_amount}`}
                        </div>
                        {booking.discount_given_by_name && (
                          <div className="text-[10px] text-gray-500 italic">By: {booking.discount_given_by_name}</div>
                        )}
                      </div>
                    ) : (
                      <span className="text-gray-400 text-xs">None</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm font-semibold">{booking.floor_name}</td>
                  <td className="px-4 py-3 text-sm">
                    {new Date(booking.booking_date).toLocaleDateString()}
                    {booking.booking_expiry && (
                      <div className={`text-xs mt-0.5 ${
                        new Date(booking.booking_expiry) < new Date()
                          ? 'text-orange-600 font-semibold'
                          : 'text-gray-400'
                      }`}>
                        Exp: {new Date(booking.booking_expiry).toLocaleDateString()}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {(() => { const s = getEffectiveStatus(booking); return (
                      <span className={`px-2 py-1 rounded text-xs font-semibold ${getStatusColor(s)}`}>
                        {s}
                      </span>
                    ); })()}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <div className="flex justify-center gap-1">
                      <button
                        onClick={() => setExpandedBookingId(expandedBookingId === booking.id ? null : booking.id)}
                        className={`p-1 rounded-md transition-colors ${expandedBookingId === booking.id ? 'bg-blue-100 text-blue-700' : 'text-gray-400 hover:bg-gray-100'}`}
                        title="View Items"
                      >
                        <Eye className="w-5 h-5" />
                      </button>
                      {booking.status === 'booked' && (
                        <button
                          onClick={() => handleCancelBooking(booking.id)}
                          className="text-red-600 hover:text-red-800 p-1"
                          title="Cancel Booking"
                        >
                          <XCircle className="w-5 h-5" />
                        </button>
                      )}
                      <button
                        onClick={() => handlePrint(booking)}
                        className="text-blue-600 hover:text-blue-800 p-1"
                        title="Print Booking"
                      >
                        <Printer className="w-5 h-5" />
                      </button>
                    </div>
                  </td>
                </tr>
                {expandedBookingId === booking.id && (
                  <tr className="bg-blue-50/30">
                    <td colSpan={7} className="px-6 py-4 border-b-2 border-blue-100 shadow-inner">
                      <div className="flex items-center gap-2 mb-3">
                        <Package className="w-4 h-4 text-blue-600" />
                        <h4 className="text-sm font-bold text-blue-800">Booking Items Detail</h4>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {booking.items?.map((item: any) => (
                          <div key={item.id} className="flex justify-between items-center p-3 border-2 rounded-xl bg-white shadow-sm hover:shadow-md transition-shadow">
                            <div className="flex flex-col">
                              <span className="font-mono text-xs font-bold text-gray-700">{item.barcode_8digit}</span>
                              <span className="text-[10px] text-gray-400 uppercase tracking-tighter">Barcode</span>
                            </div>
                            <div className="flex items-center gap-2">
                              {item.invoice_id && (
                                <div className="text-[10px] text-right mr-1">
                                  <div className="text-gray-400">Sold in</div>
                                  <div className="text-emerald-600 font-bold">SALE</div>
                                </div>
                              )}
                              <span className={`px-3 py-1 border rounded-full text-[10px] font-black uppercase tracking-wider ${getItemStatusColor(item.status)}`}>
                                {item.status || 'booked'}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                      {!booking.items?.length && (
                        <p className="text-center text-sm text-gray-400 py-4">No items listed for this booking</p>
                      )}
                    </td>
                  </tr>
                )}
              </React.Fragment>
              ))}
            </tbody>
          </table>

          {filteredBookings.length === 0 && (
            <div className="text-center py-12 text-gray-500">
              <Calendar className="w-16 h-16 mx-auto mb-4 text-gray-300" />
              <p>No bookings found</p>
            </div>
          )}
          </div>
        )}
      </div>

      {showBookingForm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="bg-gradient-to-r from-blue-600 to-cyan-600 p-6 flex justify-between items-center sticky top-0 z-50">

              <h3 className="text-2xl font-bold text-white">Create E-Booking</h3>
              <button
                onClick={() => {
                  setShowBookingForm(false);
                  resetForm();
                }}
                className="text-white hover:text-gray-200"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6">
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Customer Identity <span className="text-red-500">*</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      maxLength={10}
                      value={formData.customer_identity}
                        onChange={(e) => {
                          const identity = e.target.value.replace(/\D/g, '');
                          setFormData({ ...formData, customer_identity: identity, customer_name: '' });
                          setCustomerSearchTerm('');
                          if (identity.length === 9 || identity.length === 10) {
                            checkCustomerExists(identity);
                            fetchPreviousBookings(identity);
                          } else {
                            setPreviousBookedAmount(0);
                          }
                        }}
                      className="flex-1 px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      placeholder="Enter 10-digit mobile or 9-digit ID"
                      required
                    />
                    <button
                      type="button"
                      onClick={generateRandomIdentity}
                      className="px-4 py-2 bg-gradient-to-r from-orange-500 to-red-500 text-white rounded-lg hover:from-orange-600 hover:to-red-600 shadow-md flex items-center"
                      title="Generate Random ID"
                    >
                      <Hash className="w-5 h-5 mr-1" />
                      Generate
                    </button>
                  </div>
                  {formData.customer_name !== undefined && (
                    <div className="mt-2 space-y-2">
                      <div className="flex justify-between items-center">
                        <label className="block text-sm font-medium text-gray-700">Customer Name</label>
                        {previousBookedAmount > 0 && (
                          <div className="bg-orange-100 text-orange-800 px-3 py-1 rounded-full text-xs font-bold border border-orange-200">
                             Previous Booking Total (Today): ₹{previousBookedAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </div>
                        )}
                      </div>
                      <div className="relative" ref={customerRef}>
                        <input
                          type="text"
                          value={customerSearchTerm || formData.customer_name}
                          onChange={(e) => {
                            setCustomerSearchTerm(e.target.value);
                            setShowCustomerList(true);
                            setFormData(prev => ({ ...prev, customer_name: e.target.value }));
                          }}
                          onFocus={() => setShowCustomerList(true)}
                          className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm font-semibold text-blue-700 pr-10"
                          placeholder="Search or enter customer name"
                        />
                        <Search className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                        
                        {showCustomerList && (
                          <div className="absolute z-50 w-full mt-1 bg-white border-2 border-gray-200 rounded-lg shadow-xl max-h-60 overflow-y-auto">
                            {allCustomers.filter(c => {
                              if (!customerSearchTerm) return true;
                              return c.name?.toLowerCase().includes(customerSearchTerm.toLowerCase()) || 
                                     c.mobile?.includes(customerSearchTerm);
                            }).slice(0, 50).map(c => (
                              <div 
                                key={c.mobile} 
                                className="px-4 py-2 hover:bg-blue-50 cursor-pointer text-sm font-medium border-b last:border-0"
                                onClick={() => {
                                  setFormData({ 
                                    ...formData, 
                                    customer_name: c.name,
                                    customer_identity: c.mobile
                                  });
                                  setCustomerSearchTerm(c.name);
                                  setShowCustomerList(false);
                                  fetchPreviousBookings(c.mobile);
                                }}
                              >
                                <div className="font-bold">{c.name}</div>
                                <div className="text-xs text-gray-500">{c.mobile}</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-4">

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Floor
                    </label>
                    <select
                      value={typeof formData.floor === 'object' ? (formData.floor as any)?.id || '' : (formData.floor || '')}
                      onChange={(e) => {
                        setFormData({ ...formData, floor: e.target.value });
                      }}
                      className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      <option value="">Select Floor</option>
                      {floors.map(floor => (
                        <option key={floor.id} value={floor.id}>{floor.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    8-Digit Barcode <span className="text-red-500">*</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={8}
                      value={formData.barcode_8digit}
                      onChange={(e) => {
                        setFormData({ ...formData, barcode_8digit: e.target.value });
                      }}
                      onKeyPress={(e) => {
                        if (e.key === 'Enter' && formData.barcode_8digit.length === 8) {
                          e.preventDefault();
                          handleScanBarcode(formData.barcode_8digit);
                        }
                      }}
                      className="flex-1 px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      placeholder="Enter or scan 8-digit code"
                    />
                    <button
                      type="button"
                      onClick={() => setShowItemSelect(true)}
                      disabled={!selectedFloor}
                      className="px-4 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 text-white rounded-lg hover:from-purple-700 hover:to-indigo-700 disabled:from-gray-400 disabled:to-gray-500"
                    >
                      <Eye className="w-5 h-5" />
                    </button>
                  </div>
                  {!selectedFloor && <p className="text-xs text-orange-600 mt-1">Select floor first to browse items</p>}
                </div>

                {bookingItems.length > 0 && (
                  <div className="bg-gray-50 border-2 border-gray-200 rounded-lg overflow-hidden">
                    <div className="bg-gray-100 px-4 py-2 border-b-2 border-gray-200 flex justify-between items-center">
                      <h4 className="font-semibold text-gray-700 flex items-center">
                        <Package className="w-4 h-4 mr-2" />
                        Items to Book ({bookingItems.length})
                      </h4>
                    </div>
                    <div className="max-h-60 overflow-y-auto">
                      <table className="w-full">
                        <thead className="bg-gray-50 sticky top-0">
                          <tr>
                            <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Code</th>
                            <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Item</th>
                            <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase">Price</th>
                            <th className="px-4 py-2 text-center text-xs font-medium text-gray-500 uppercase">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-200">
                          {bookingItems.map((item, idx) => (
                             <tr key={idx} className="hover:bg-gray-50">
                               <td className="px-4 py-2 text-sm font-mono text-gray-600">{item.barcode_8digit}</td>
                               <td className="px-4 py-2 text-sm">
                                 <div className="font-medium text-gray-800">{item.design_no}</div>
                                 <div className="text-xs text-gray-500">
                                   {item.product_group_name} • {item.color_name} • {item.size_name}
                                 </div>
                                 <div className="mt-2">
                                   <label className="text-[10px] uppercase text-gray-500 block mb-1">Salesman</label>
                                   <select
                                     value={item.salesman_id || ''}
                                     onChange={(e) => {
                                       const newItems = [...bookingItems];
                                       const s = salesmen.find(sm => sm.id === e.target.value);
                                       newItems[idx] = { 
                                         ...newItems[idx], 
                                         salesman_id: e.target.value,
                                         salesman_name: s?.name
                                       };
                                       setBookingItems(newItems);
                                     }}
                                     className="w-full text-xs border border-gray-300 rounded px-2 py-1 bg-white focus:ring-1 focus:ring-blue-500"
                                   >
                                     <option value="">Select Salesman</option>
                                     {salesmen.map(s => (
                                       <option key={s.id} value={s.id}>{s.name} ({s.salesman_code})</option>
                                     ))}
                                   </select>
                                 </div>
                               </td>
                               <td className="px-4 py-2 text-sm text-right font-medium">
                                 {item.discount_value && item.discount_value > 0 ? (
                                   <div>
                                     <span className="line-through text-gray-400 text-xs block">₹{item.mrp}</span>
                                     <span className="text-green-600 font-bold">
                                       ₹{(Number(item.mrp || 0) - (item.discount_type === 'percentage' ? (Number(item.mrp || 0) * Number(item.discount_value || 0)) / 100 : Number(item.discount_value || 0))).toFixed(2)}
                                     </span>
                                   </div>
                                 ) : (
                                   `₹${item.mrp}`
                                 )}
                               </td>
                               <td className="px-4 py-2 text-center">
                                 <button
                                   type="button"
                                   onClick={() => removeBookingItem(item.barcode_8digit)}
                                   className="text-red-500 hover:text-red-700 p-1"
                                 >
                                   <X className="w-4 h-4" />
                                 </button>
                               </td>
                             </tr>
                           ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {isSubAdmin && (
                  <div className="bg-blue-50 p-4 rounded-lg border-2 border-blue-200">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Discount Type
                        </label>
                        <select
                          value={formData.discount_type}
                          onChange={(e) => setFormData({ ...formData, discount_type: e.target.value as 'amount' | 'percent' })}
                          className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                        >
                          <option value="amount">Amount (₹)</option>
                          <option value="percent">Percentage (%)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Discount Value
                        </label>
                        <input
                          type="number"
                          value={formData.discount_amount === 0 ? '' : formData.discount_amount}
                          onChange={(e) => setFormData({ ...formData, discount_amount: e.target.value === '' ? 0 : parseFloat(e.target.value) || 0 })}
                          className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                          placeholder="0.00"
                          min={0}
                        />
                      </div>
                    </div>
                    <div className="mt-2 text-xs text-blue-600 font-semibold">
                      Discount applied by: {roleName}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Booking Expiry (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={formData.booking_expiry}
                    onChange={(e) => setFormData({ ...formData, booking_expiry: e.target.value })}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Notes
                  </label>
                  <textarea
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    rows={2}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    setShowBookingForm(false);
                    resetForm();
                  }}
                  className="px-6 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createBookingMutation.isPending}
                  className="px-6 py-2 bg-gradient-to-r from-blue-600 to-cyan-600 text-white rounded-lg hover:from-blue-700 hover:to-cyan-700 disabled:from-gray-400 disabled:to-gray-500 flex items-center shadow-md"
                >
                  <Save className="w-5 h-5 mr-2" />
                  {createBookingMutation.isPending ? 'Creating...' : `Create Booking (${bookingItems.length})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showItemSelect && selectedFloor && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-6xl w-full max-h-[80vh] overflow-hidden flex flex-col">
            <div className="bg-gradient-to-r from-purple-600 to-indigo-600 p-6 flex items-center justify-between">
              <h3 className="text-2xl font-bold text-white">Select Item from Floor</h3>
              <button
                onClick={() => setShowItemSelect(false)}
                className="p-2 hover:bg-white/20 rounded-lg transition text-white"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              <table className="w-full">
                <thead className="bg-gradient-to-r from-gray-100 to-gray-200 sticky top-0">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Image</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">8-Digit Code</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Design</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Details</th>
                    <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Available</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">MRP</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Discount</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Final Price</th>
                    <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-gray-200">
                  {availableItems.map((item) => (
                    <tr key={item.barcode_8digit} className="hover:bg-purple-50 transition-colors">
                      <td className="px-4 py-3">
                        {item.photos && item.photos.length > 0 ? (
                          <img
                            src={item.photos.join(',')}
                            alt={item.design_no}
                            className="w-16 h-16 object-cover rounded-lg border-2 border-gray-200"
                            onError={(e) => {
                              e.currentTarget.src = 'https://via.placeholder.com/64?text=No+Image';
                            }}
                          />
                        ) : (
                          <div className="w-16 h-16 bg-gray-200 rounded-lg flex items-center justify-center text-gray-400 text-xs">
                            No Image
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="bg-gradient-to-r from-purple-600 to-indigo-600 text-white px-2 py-1 rounded font-mono font-semibold text-sm">
                          {item.barcode_8digit}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold">{item.design_no}</td>
                      <td className="px-4 py-3 text-sm">
                        {item.product_group_name} • {item.color_name} • {item.size_name}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="bg-emerald-100 text-emerald-800 px-2 py-1 rounded font-semibold">
                          {item.available_quantity}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">₹{item.mrp}</td>
                      <td className="px-4 py-3 text-right">
                        {item.discount_value && item.discount_value > 0 ? (
                          <span className="text-red-600 font-semibold">
                            {item.discount_type === 'percentage' ? `${item.discount_value}%` : `₹${item.discount_value}`}
                          </span>
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-green-600">
                        ₹{(Number(item.mrp || 0) - (item.discount_type === 'percentage' ? (Number(item.mrp || 0) * Number(item.discount_value || 0)) / 100 : Number(item.discount_value || 0))).toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          onClick={() => {
                            handleScanBarcode(item.barcode_8digit);
                            setShowItemSelect(false);
                          }}
                          className="px-4 py-1 bg-gradient-to-r from-blue-600 to-cyan-600 text-white rounded hover:from-blue-700 hover:to-cyan-700 text-sm font-semibold shadow-md"
                        >
                          Select
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {availableItems.length === 0 && (
                <div className="text-center py-12 text-gray-500">
                  <Package className="w-16 h-16 mx-auto mb-4 text-gray-300" />
                  <p>No available items on this floor</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showCustomerPrompt && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="bg-gradient-to-r from-blue-600 to-cyan-600 p-6 flex justify-between items-center sticky top-0">
              <h3 className="text-2xl font-bold text-white">Add New Customer</h3>
              <button
                onClick={() => {
                  setShowCustomerPrompt(false);
                  setFormData(prev => ({ ...prev, customer_identity: '', customer_name: '' }));
                }}
                className="text-white hover:text-gray-200"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="p-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Mobile Number <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    value={formData.customer_identity}
                    disabled
                    className="w-full px-4 py-2 border-2 border-gray-200 bg-gray-50 rounded-lg text-gray-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Customer Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={newCustomerFormData.name}
                    onChange={(e) => setNewCustomerFormData({...newCustomerFormData, name: e.target.value})}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    placeholder="Enter full name"
                    autoFocus
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Email
                  </label>
                  <input
                    type="email"
                    value={newCustomerFormData.email}
                    onChange={(e) => setNewCustomerFormData({...newCustomerFormData, email: e.target.value})}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    placeholder="customer@example.com"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Loyalty Card No (Manual)
                  </label>
                  <input
                    type="text"
                    value={newCustomerFormData.card_no}
                    onChange={(e) => setNewCustomerFormData({...newCustomerFormData, card_no: e.target.value.toUpperCase()})}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-mono"
                    placeholder="Enter Card Number"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    GSTIN
                  </label>
                  <input
                    type="text"
                    value={newCustomerFormData.gstin}
                    onChange={(e) => setNewCustomerFormData({...newCustomerFormData, gstin: e.target.value.toUpperCase()})}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    placeholder="Optional"
                    maxLength={15}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Birthday
                  </label>
                  <input
                    type="date"
                    value={newCustomerFormData.birthday}
                    onChange={(e) => setNewCustomerFormData({...newCustomerFormData, birthday: e.target.value})}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Anniversary
                  </label>
                  <input
                    type="date"
                    value={newCustomerFormData.anniversary}
                    onChange={(e) => setNewCustomerFormData({...newCustomerFormData, anniversary: e.target.value})}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Address
                  </label>
                  <textarea
                    value={newCustomerFormData.address}
                    onChange={(e) => setNewCustomerFormData({...newCustomerFormData, address: e.target.value})}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    rows={2}
                    placeholder="Enter full address"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    City
                  </label>
                  <select
                    value={newCustomerFormData.city}
                    onChange={(e) => setNewCustomerFormData({...newCustomerFormData, city: e.target.value})}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="">Select City</option>
                    {cities.map(city => (
                      <option key={city.id} value={city.id}>{city.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    PIN Code
                  </label>
                  <input
                    type="text"
                    value={newCustomerFormData.pincode}
                    onChange={(e) => setNewCustomerFormData({...newCustomerFormData, pincode: e.target.value.replace(/\D/g, '')})}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    placeholder="6 digits"
                    maxLength={6}
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Notes
                  </label>
                  <textarea
                    value={newCustomerFormData.notes}
                    onChange={(e) => setNewCustomerFormData({...newCustomerFormData, notes: e.target.value})}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    rows={2}
                    placeholder="Optional notes"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    setShowCustomerPrompt(false);
                    setError('');
                    setFormData(prev => ({ ...prev, customer_identity: '', customer_name: '' }));
                  }}
                  className="px-6 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={createNewCustomer}
                  className="px-6 py-2 bg-gradient-to-r from-blue-600 to-cyan-600 text-white rounded-lg hover:from-blue-700 hover:to-cyan-700 shadow-md flex items-center"
                >
                  <Save className="w-5 h-5 mr-2" />
                  Add Customer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {showPrintSlip && selectedBookingId && (
        <EBookingSlip 
          bookingId={selectedBookingId} 
          onClose={() => {
            setShowPrintSlip(false);
            setSelectedBookingId(null);
          }} 
        />
      )}
      {printCardCustomer && (
        <LoyaltyCardPrint 
          customer={printCardCustomer} 
          onClose={() => setPrintCardCustomer(null)} 
        />
      )}
    </div>
  );
}
