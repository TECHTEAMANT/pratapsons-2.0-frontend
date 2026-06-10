import { useState, useEffect } from 'react';
import { dashboardApi, salesApi, inventoryApi, customersApi } from '../lib/api';
import { TrendingUp, Package, Users, IndianRupee } from 'lucide-react';

export default function Dashboard() {
  const [stats, setStats] = useState({
    todaySales: 0,
    todayInvoices: 0,
    availableItems: 0,
    totalCustomers: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadDashboardData();
  }, []);

  const loadDashboardData = async () => {
    try {
      const today = new Date().toISOString().split('T')[0];

      const [dashRes, todayInvoicesRes, itemsRes, customersRes] = await Promise.all([
        dashboardApi.getStats().catch(() => null),
        salesApi.getInvoices({ date: today }).catch(() => null),
        inventoryApi.findAll({ status: 'Available' }).catch(() => null),
        customersApi.findAll().catch(() => null),
      ]);

      // If backend has a dashboard stats endpoint, prefer it
      if (dashRes?.success && dashRes.data) {
        const d = dashRes.data as any;
        setStats({
          todaySales: d.today_sales ?? 0,
          todayInvoices: d.today_invoice_count ?? 0,
          availableItems: d.available_items ?? 0,
          totalCustomers: d.total_customers ?? 0,
        });
        return;
      }

      // Fallback: compute from individual endpoints
      const invoices = Array.isArray(todayInvoicesRes?.data) ? todayInvoicesRes!.data : [];
      const todaySales = invoices.reduce((sum: number, inv: any) => sum + (inv.net_payable || 0), 0);
      const items = Array.isArray(itemsRes?.data) ? itemsRes!.data : [];
      const customers = Array.isArray(customersRes?.data) ? customersRes!.data : [];

      setStats({
        todaySales,
        todayInvoices: invoices.length,
        availableItems: items.length,
        totalCustomers: customers.length,
      });
    } catch (error) {
      console.error('Error loading dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-black text-slate-800 tracking-tight">Dashboard Overview</h1>
        <button
          onClick={loadDashboardData}
          className="px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 shadow-sm transition-all active:scale-95 text-[10px] font-bold uppercase tracking-wider"
        >
          Refresh Data
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1 */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-4 hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-3">
            <div className="bg-blue-50 p-2 rounded-lg">
              <IndianRupee className="w-5 h-5 text-blue-600" />
            </div>
          </div>
          <h3 className="text-slate-500 text-[10px] font-bold uppercase tracking-wider mb-1">Today's Sales</h3>
          <p className="text-2xl font-black text-slate-800 tracking-tight">₹{stats.todaySales.toLocaleString('en-IN')}</p>
          <p className="text-[10px] text-slate-400 font-medium mt-1 uppercase">{stats.todayInvoices} Invoices Issued</p>
        </div>

        {/* Card 2 */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-4 hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-3">
            <div className="bg-green-50 p-2 rounded-lg">
              <Package className="w-5 h-5 text-green-600" />
            </div>
          </div>
          <h3 className="text-slate-500 text-[10px] font-bold uppercase tracking-wider mb-1">Available Items</h3>
          <p className="text-2xl font-black text-slate-800 tracking-tight">{stats.availableItems}</p>
          <p className="text-[10px] text-slate-400 font-medium mt-1 uppercase">Units In Stock</p>
        </div>

        {/* Card 3 */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-4 hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-3">
            <div className="bg-orange-50 p-2 rounded-lg">
              <Users className="w-5 h-5 text-orange-600" />
            </div>
          </div>
          <h3 className="text-slate-500 text-[10px] font-bold uppercase tracking-wider mb-1">Total Customers</h3>
          <p className="text-2xl font-black text-slate-800 tracking-tight">{stats.totalCustomers}</p>
          <p className="text-[10px] text-slate-400 font-medium mt-1 uppercase">Registered Profiles</p>
        </div>

        {/* Card 4 */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-4 hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-3">
            <div className="bg-pink-50 p-2 rounded-lg">
              <TrendingUp className="w-5 h-5 text-pink-600" />
            </div>
          </div>
          <h3 className="text-slate-500 text-[10px] font-bold uppercase tracking-wider mb-1">Performance</h3>
          <p className="text-2xl font-black text-slate-800 tracking-tight">Excellent</p>
          <p className="text-[10px] text-slate-400 font-medium mt-1 uppercase">System Status: Active</p>
        </div>
      </div>

      <div className="bg-gradient-to-br from-blue-600 to-indigo-700 rounded-2xl p-6 text-white shadow-xl shadow-blue-100 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full -translate-y-1/2 translate-x-1/2 blur-3xl" />
        <h2 className="text-xl font-black mb-2 relative z-10 uppercase tracking-tight">Welcome to INVENTO ERP</h2>
        <p className="text-blue-100 mb-6 relative z-10 text-sm font-medium">Complete inventory management system for ladies garment showroom</p>
        
        <ul className="space-y-3 relative z-10 grid grid-cols-1 md:grid-cols-2">
          <li className="flex items-center gap-2 text-sm font-bold">
            <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center text-[10px]">✓</span>
            <span>Barcode-driven inventory management</span>
          </li>
          <li className="flex items-center gap-2 text-sm font-bold">
            <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center text-[10px]">✓</span>
            <span>Auto GST calculation (5% / 18%)</span>
          </li>
          <li className="flex items-center gap-2 text-sm font-bold">
            <span className="text-blue-200">✓</span>
            <span>Loyalty points system</span>
          </li>
          <li className="flex items-center gap-2 text-sm font-bold">
            <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center text-[10px]">✓</span>
            <span>Multi-floor operations</span>
          </li>
        </ul>
      </div>
    </div>
  );
}
