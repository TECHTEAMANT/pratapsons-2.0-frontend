import React, { useState, useEffect } from 'react';
import { customersApi, mastersApi } from '../lib/api';
import { formatLoyaltyCardNumber } from '../utils/loyalty';
import { Users, Plus, Edit2, Trash2, Save, X, Search, Gift, CreditCard, FileText } from 'lucide-react';
import LoyaltyCardPrint from './LoyaltyCardPrint';
import CustomerStatementPrint from './CustomerStatementPrint';

interface Customer {
  id: string;
  mobile: string;
  card_no: string | null;
  name: string;
  email: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  gstin: string | null;
  loyalty_points_balance: number;
  total_purchases: number;
  total_visits: number;
  last_purchase_date: string | null;
  birthday: string | null;
  anniversary: string | null;
  status: string;
  notes: string | null;
  created_at: string;
}

const formatDate = (dateStr: string) => {
  if (!dateStr) return '';
  const [year, month, day] = dateStr.split('-');
  const date = new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

const isToday = (dateStr: string) => {
  if (!dateStr) return false;
  const today = new Date();
  const [_, month, day] = dateStr.split('-');
  return today.getDate() === parseInt(day) && (today.getMonth() + 1) === parseInt(month);
};

export default function CustomerManagement() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [cities, setCities] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [activeTab, setActiveTab] = useState<'loyal' | 'walking'>('loyal');
  const [isSearching, setIsSearching] = useState(false);
  const [printCardCustomer, setPrintCardCustomer] = useState<Customer | null>(null);
  const [statementCustomer, setStatementCustomer] = useState<Customer | null>(null);

  const [formData, setFormData] = useState({
    mobile: '',
    name: '',
    card_no: '',
    email: '',
    address: '',
    city: '',
    pincode: '',
    gstin: '',
    birthday: '',
    anniversary: '',
    status: 'active',
    notes: '',
  });

  useEffect(() => {
    loadCustomers();
    loadCities();
    // Silently assign card numbers to any existing customers who don't have one
    customersApi.backfillCards().catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadCustomers(searchQuery);
    }, 600);
    return () => clearTimeout(timer);
  }, [searchQuery, activeTab]);

  const loadCustomers = async (search?: string) => {
    try {
      if (search) setIsSearching(true);
      else setLoading(true);

      const res = await customersApi.findAll({ 
        search: search || undefined,
        limit: 100 // Fetch a bit more for the current view
      });
      if (!res.success) throw new Error(res.message);
      setCustomers(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
      setIsSearching(false);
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!formData.mobile || formData.mobile.length !== 10) {
      setError('Please enter a valid 10-digit mobile number');
      return;
    }

    if (!formData.name) {
      setError('Please enter customer name');
      return;
    }

    setLoading(true);

    try {
      const customerData = {
        mobile: formData.mobile,
        name: formData.name,
        card_no: formData.card_no.trim() || undefined,
        email: formData.email || null,
        address: formData.address || null,
        city: formData.city || null,
        pincode: formData.pincode || null,
        gstin: formData.gstin || null,
        birthday: formData.birthday || null,
        anniversary: formData.anniversary || null,
        status: formData.status,
        notes: formData.notes || null,
      };

      if (editingCustomer) {
        const res = await customersApi.update(editingCustomer.id, customerData);
        if (!res.success) throw new Error(res.message || 'Failed to update customer');
        setSuccess('Customer updated successfully');
        setShowForm(false);
        setEditingCustomer(null);
        resetForm();
        loadCustomers();
      } else {
        const res = await customersApi.create(customerData);
        if (!res.success) throw new Error(res.message || 'Failed to add customer');
        setSuccess('Customer added successfully! 🎉');
        setShowForm(false);
        setEditingCustomer(null);
        resetForm();
        loadCustomers();
        // Auto-show card print modal for new customers
        if (res.data) {
          setPrintCardCustomer(res.data as Customer);
        }
      }
      setTimeout(() => setSuccess(''), 4000);
    } catch (err: any) {
      setError(err.message || 'Failed to save customer');
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (customer: Customer) => {
    setEditingCustomer(customer);
    setFormData({
      mobile: customer.mobile,
      name: customer.name,
      card_no: customer.card_no || '',
      email: customer.email || '',
      address: customer.address || '',
      city: customer.city || '',
      pincode: customer.pincode || '',
      gstin: customer.gstin || '',
      birthday: customer.birthday || '',
      anniversary: customer.anniversary || '',
      status: customer.status,
      notes: customer.notes || '',
    });
    setShowForm(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this customer?')) return;

    try {
      const res = await customersApi.update(id, { status: 'deleted' });
      if (!res.success) throw new Error(res.message || 'Failed to delete customer');
      setSuccess('Customer deleted successfully');
      loadCustomers();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      setError(err.message || 'Failed to delete customer');
    }
  };

  const resetForm = () => {
    setFormData({
      mobile: '',
      name: '',
      card_no: '',
      email: '',
      address: '',
      city: '',
      pincode: '',
      gstin: '',
      birthday: '',
      anniversary: '',
      status: 'active',
      notes: '',
    });
    setEditingCustomer(null);
  };

  const filteredCustomers = customers;

  return (
    <div className="w-full min-w-0 overflow-hidden">
      <div className="bg-white rounded-xl shadow-lg p-6">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center">
            <Users className="w-8 h-8 text-blue-600 mr-3" />
            <div>
              <h2 className="text-3xl font-bold text-gray-800">Customer Management</h2>
              <p className="text-sm text-gray-600">Manage customer information and loyalty</p>
            </div>
          </div>
          <button
            onClick={() => {
              resetForm();
              setShowForm(true);
            }}
            className="px-4 py-2 bg-gradient-to-r from-blue-600 to-cyan-600 text-white rounded-lg hover:from-blue-700 hover:to-cyan-700 flex items-center shadow-md"
          >
            <Plus className="w-5 h-5 mr-2" />
            Add Customer
          </button>

          <button
            onClick={async () => {
              const now = new Date();
              try {
                setSuccess('');
                setError('');
                const res = await customersApi.processLoyalty(now.getMonth() + 1, now.getFullYear());
                if (res.success) {
                  const d = res.data as { birthdayCount: number; anniversaryCount: number };
                  setSuccess(`✨ Loyalty processed for ${now.toLocaleString('default', { month: 'long' })} ${now.getFullYear()}: ${d.birthdayCount} birthday + ${d.anniversaryCount} anniversary points awarded.`);
                  loadCustomers();
                } else {
                  setError('Failed to process loyalty points.');
                }
              } catch (err: any) {
                setError(err.message || 'Error processing loyalty points.');
              }
            }}
            className="px-4 py-2 bg-gradient-to-r from-orange-500 to-amber-500 text-white rounded-lg hover:from-orange-600 hover:to-amber-600 flex items-center shadow-md"
            title="Award birthday & anniversary points for the current month"
          >
            <Gift className="w-5 h-5 mr-2" />
            Process This Month's Loyalty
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

        <div className="flex border-b border-gray-200 mb-6">
          <button
            onClick={() => setActiveTab('loyal')}
            className={`px-6 py-2 text-sm font-bold border-b-2 transition-colors ${
              activeTab === 'loyal' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-blue-600'
            }`}
          >
            Loyal Customers (10-Digit)
          </button>
          <button
            onClick={() => setActiveTab('walking')}
            className={`px-6 py-2 text-sm font-bold border-b-2 transition-colors ${
              activeTab === 'walking' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-blue-600'
            }`}
          >
            Walking Customers (Generated ID)
          </button>
        </div>

          <div className="mb-6">
          <div className="relative">
            <Search className="absolute left-3 top-3 text-gray-400 w-5 h-5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${activeTab} customers (name, mobile, card no.)...`}
              className="w-full pl-10 pr-12 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
            {isSearching && (
              <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
                <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-600"></div>
              </div>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-2 border-gray-200">
            <thead className="bg-gradient-to-r from-blue-100 to-cyan-100">
              <tr>
                <th className="px-3 py-3 text-left text-xs font-bold text-gray-700 uppercase">Mobile</th>
                <th className="px-3 py-3 text-left text-xs font-bold text-gray-700 uppercase">Card No.</th>
                <th className="px-3 py-3 text-left text-xs font-bold text-gray-700 uppercase">Name</th>
                <th className="px-3 py-3 text-left text-xs font-bold text-gray-700 uppercase">Email</th>
                <th className="px-3 py-3 text-right text-xs font-bold text-gray-700 uppercase">Points</th>
                <th className="px-3 py-3 text-right text-xs font-bold text-gray-700 uppercase">Total Sales</th>
                <th className="px-3 py-3 text-center text-xs font-bold text-gray-700 uppercase">Visits</th>
                <th className="px-3 py-3 text-center text-xs font-bold text-gray-700 uppercase">Specials</th>
                <th className="px-3 py-3 text-center text-xs font-bold text-gray-700 uppercase">Status</th>
                <th className="px-3 py-3 text-center text-xs font-bold text-gray-700 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y-2 divide-gray-200">
              {filteredCustomers.map(customer => (
                <tr key={customer.id} className="hover:bg-blue-50 transition-colors">
                  <td className="px-3 py-3 font-semibold">{customer.mobile}</td>
                  <td className="px-3 py-3">
                    <span className="font-mono text-[10px] bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded tracking-widest whitespace-nowrap">
                      {formatLoyaltyCardNumber(customer.card_no)}
                    </span>
                  </td>
                  <td className="px-3 py-3 max-w-[150px] whitespace-normal line-clamp-2">{customer.name}</td>
                  <td className="px-3 py-3 text-xs truncate max-w-[120px]">{customer.email || '-'}</td>
                  <td className="px-3 py-3 text-right">
                    <span className="bg-gradient-to-r from-yellow-100 to-orange-100 text-orange-800 px-2 py-1 rounded font-semibold text-xs">
                      {Number(customer.loyalty_points_balance || 0).toLocaleString('en-IN', { maximumFractionDigits: 1 })}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right font-semibold text-sm">
                    ₹{Number(customer.total_purchases || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </td>
                  <td className="px-3 py-3 text-center text-sm">{customer.total_visits || 0}</td>
                  <td className="px-3 py-3 text-center text-[10px] leading-tight">
                    {customer.birthday && (
                      <div className={`${isToday(customer.birthday) ? 'text-pink-600 font-bold bg-pink-100 px-1.5 py-0.5 rounded animate-pulse' : 'text-pink-600'}`} title="Birthday">
                        🎂 {formatDate(customer.birthday)}
                      </div>
                    )}
                    {customer.anniversary && (
                      <div className={`${isToday(customer.anniversary) ? 'text-purple-600 font-bold bg-purple-100 px-1.5 py-0.5 rounded animate-pulse' : 'text-purple-600'}`} title="Anniversary">
                        💑 {formatDate(customer.anniversary)}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3 text-center">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                      customer.status === 'active'
                        ? 'bg-green-100 text-green-800'
                        : 'bg-red-100 text-red-800'
                    }`}>
                      {customer.status}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-center">
                    <div className="flex justify-center gap-1.5">
                      <button
                        onClick={() => setPrintCardCustomer(customer)}
                        className="text-yellow-600 hover:text-yellow-800 p-0.5"
                        title="Print Loyalty Card"
                      >
                        <CreditCard className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setStatementCustomer(customer)}
                        className="text-slate-700 hover:text-slate-900 p-0.5"
                        title="Customer Statement"
                      >
                        <FileText className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleEdit(customer)}
                        className="text-blue-600 hover:text-blue-800 p-0.5"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(customer.id)}
                        className="text-red-600 hover:text-red-800 p-0.5"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {filteredCustomers.length === 0 && (
            <div className="text-center py-12 text-gray-500">
              <Users className="w-16 h-16 mx-auto mb-4 text-gray-300" />
              <p>No customers found</p>
            </div>
          )}
        </div>
      </div>

      {showForm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="bg-gradient-to-r from-blue-600 to-cyan-600 p-6 flex justify-between items-center sticky top-0">
              <h3 className="text-2xl font-bold text-white">
                {editingCustomer ? 'Edit Customer' : 'Add New Customer'}
              </h3>
              <button
                onClick={() => {
                  setShowForm(false);
                  resetForm();
                }}
                className="text-white hover:text-gray-200"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Mobile Number <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    maxLength={10}
                    value={formData.mobile}
                    onChange={(e) => setFormData({ ...formData, mobile: e.target.value.replace(/\D/g, '') })}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    required
                    disabled={!!editingCustomer}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Customer Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2 flex items-center gap-1">
                    <CreditCard className="w-4 h-4 text-blue-500" />
                    Loyalty Card No.
                    {!editingCustomer && <span className="text-[10px] text-gray-400 font-normal ml-1">(auto-generated if blank)</span>}
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={formData.card_no}
                      onChange={(e) => setFormData({ ...formData, card_no: e.target.value.toUpperCase() })}
                      placeholder={editingCustomer ? 'Enter new card number or leave unchanged' : 'e.g. PSH1234567890 (auto if blank)'}
                      className="flex-1 px-4 py-2 border-2 border-blue-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-mono text-sm tracking-widest bg-blue-50"
                      maxLength={20}
                    />
                    {formData.card_no && (
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, card_no: '' })}
                        className="px-3 py-2 text-xs bg-gray-100 text-gray-600 rounded-lg hover:bg-gray-200 border border-gray-300"
                        title="Clear (will auto-generate on save)"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {editingCustomer && formData.card_no === '' && (
                    <p className="text-[10px] text-amber-600 mt-1 font-semibold">⚠ Clearing will keep the existing card number unchanged on save.</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2 flex items-center gap-1">
                    <CreditCard className="w-4 h-4 text-blue-500" />
                    Loyalty Card No.
                    {!editingCustomer && <span className="text-[10px] text-gray-400 font-normal ml-1">(auto-generated if blank)</span>}
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={formData.card_no}
                      onChange={(e) => setFormData({ ...formData, card_no: e.target.value.toUpperCase() })}
                      placeholder={editingCustomer ? 'Enter new card number or leave unchanged' : 'e.g. PSH1234567890 (auto if blank)'}
                      className="flex-1 px-4 py-2 border-2 border-blue-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-mono text-sm tracking-widest bg-blue-50"
                      maxLength={20}
                    />
                    {formData.card_no && (
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, card_no: '' })}
                        className="px-3 py-2 text-xs bg-gray-100 text-gray-600 rounded-lg hover:bg-gray-200 border border-gray-300"
                        title="Clear (will auto-generate on save)"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {editingCustomer && formData.card_no === '' && (
                    <p className="text-[10px] text-amber-600 mt-1 font-semibold">⚠ Clearing will keep the existing card number unchanged on save.</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Email
                  </label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    GSTIN
                  </label>
                  <input
                    type="text"
                    value={formData.gstin}
                    onChange={(e) => setFormData({ ...formData, gstin: e.target.value.toUpperCase() })}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    maxLength={15}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Birthday
                  </label>
                  <input
                    type="date"
                    value={formData.birthday}
                    onChange={(e) => setFormData({ ...formData, birthday: e.target.value })}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Anniversary
                  </label>
                  <input
                    type="date"
                    value={formData.anniversary}
                    onChange={(e) => setFormData({ ...formData, anniversary: e.target.value })}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Address
                  </label>
                  <textarea
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    rows={2}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    City
                  </label>
                  <select
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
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
                    maxLength={6}
                    value={formData.pincode}
                    onChange={(e) => setFormData({ ...formData, pincode: e.target.value.replace(/\D/g, '') })}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Status
                  </label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>

                <div className="md:col-span-2">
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
                    setShowForm(false);
                    resetForm();
                  }}
                  className="px-6 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-6 py-2 bg-gradient-to-r from-blue-600 to-cyan-600 text-white rounded-lg hover:from-blue-700 hover:to-cyan-700 disabled:from-gray-400 disabled:to-gray-500 flex items-center shadow-md"
                >
                  <Save className="w-5 h-5 mr-2" />
                  {loading ? 'Saving...' : editingCustomer ? 'Update Customer' : 'Add Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {statementCustomer && (
        <CustomerStatementPrint
          mobile={statementCustomer.mobile}
          onClose={() => setStatementCustomer(null)}
        />
      )}
      {/* Loyalty Card Print Modal */}
      {printCardCustomer && (
        <LoyaltyCardPrint
          customer={printCardCustomer}
          onClose={() => setPrintCardCustomer(null)}
        />
      )}
    </div>
  );
}
