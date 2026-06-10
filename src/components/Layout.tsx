import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { usePermissions } from '../hooks/usePermissions';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  LogOut,
  Menu,
  Barcode,
  Database,
  Printer,
  FileText,
  BarChart3,
  FileJson,
  PackageX,
  Users,
  Calendar,
  UserPlus,
  Truck,
  Receipt,
  AlertTriangle,
  Ticket,
  KeyRound,
  Wallet,
} from 'lucide-react';
import ChangePasswordModal from './ChangePasswordModal';

interface LayoutProps {
  children: React.ReactNode;
  currentPage: string;
  onNavigate: (page: string) => void;
}

export default function Layout({ children, currentPage, onNavigate }: LayoutProps) {
  const { user, signOut } = useAuth();
  const { permissions, roleName } = usePermissions();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const displayName = user?.name || user?.mobile || user?.email || '';
  const userInitial = displayName ? displayName[0]?.toUpperCase() : '';

  const allNavigation = [
    { name: 'Dashboard', icon: LayoutDashboard, page: 'dashboard', requiresPermission: 'can_view_dashboard' },
    { name: 'Customer Management', icon: UserPlus, page: 'customer-management', requiresPermission: 'can_manage_masters' },
    { name: 'E-Booking', icon: Calendar, page: 'e-booking', requiresPermission: 'can_manage_sales' },
    { name: 'Billing', icon: ShoppingCart, page: 'billing', requiresPermission: 'can_manage_sales' },
    { name: 'Sales Invoices', icon: FileText, page: 'sales-invoices', requiresPermission: 'can_manage_sales' },
    { name: 'Payment Receipts', icon: Receipt, page: 'payment-receipts', requiresPermission: 'can_manage_sales' },
    { name: 'Pending Deliveries', icon: Truck, page: 'pending-deliveries', requiresPermission: 'can_manage_sales' },
    { name: 'Credit Coupons', icon: Ticket, page: 'credit-coupons', requiresPermission: 'can_manage_sales' },
    { name: 'Wallet Ledger', icon: Wallet, page: 'wallet-ledger', requiresPermission: 'can_manage_sales' },
    { name: 'Sales Return', icon: PackageX, page: 'sales-return', requiresPermission: 'can_manage_sales' },
    { name: 'Sales Orders', icon: ShoppingCart, page: 'sales-orders', requiresPermission: 'can_manage_sales' },
    { name: 'Barcode Management', icon: Printer, page: 'barcode-management', requiresPermission: 'can_manage_inventory' },
    { name: 'Inventory', icon: Package, page: 'inventory', requiresPermission: 'can_manage_inventory' },
    { name: 'Defective Stock', icon: AlertTriangle, page: 'defective-stock', requiresPermission: 'can_manage_inventory' },
    { name: 'Add Item', icon: Barcode, page: 'add-item', requiresPermission: 'can_manage_inventory' },
    { name: 'Purchase Orders', icon: FileText, page: 'purchase-orders', requiresPermission: 'can_manage_purchases' },
    { name: 'Purchase Invoice', icon: FileText, page: 'purchase-invoice', requiresPermission: 'can_manage_purchases' },
    { name: 'Purchase Return', icon: PackageX, page: 'purchase-return', requiresPermission: 'can_manage_purchases' },
    { name: 'Reports', icon: BarChart3, page: 'reports', requiresPermission: 'can_view_reports' },
    { name: 'Master Data', icon: Database, page: 'master-data', requiresPermission: 'can_manage_masters' },
    { name: 'User Management', icon: Users, page: 'user-management', requiresPermission: 'can_manage_users' },
    { name: 'Tally Sync', icon: FileJson, page: 'tally-sync', requiresPermission: 'can_manage_purchases' },
  ];

  const navigation = allNavigation.filter(item => {
    const normalizedRole = roleName?.toLowerCase();
    if (normalizedRole === 'vendor') {
      const allowedPages = ['purchase-orders', 'purchase-invoice', 'purchase-return', 'inventory', 'reports'];
      return allowedPages.includes(item.page);
    }
    const hasPermission = item.requiresPermission === null || (permissions as any)[item.requiresPermission];
    return hasPermission;
  });

  return (
    <div className="h-screen w-full bg-[#F8FAFC] font-sans antialiased text-slate-900 overflow-hidden flex">
      {/* Sidebar */}
      <aside
        className={`bg-white border-r border-slate-200 flex flex-col shrink-0 h-full transition-all duration-300 ease-in-out z-30 ${
          sidebarOpen ? 'w-64 opacity-100' : 'w-0 opacity-0 overflow-hidden'
        }`}
      >
        <div className="h-full flex flex-col w-64">
          <div className="h-20 flex items-center px-6 border-b border-slate-100 bg-white shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-br from-blue-600 to-indigo-700 rounded-xl flex items-center justify-center shadow-lg shadow-blue-200">
                <LayoutDashboard className="w-6 h-6 text-white" />
              </div>
              <div className="flex flex-col">
                <span className="text-xl font-black tracking-tighter text-slate-800 leading-none">INVENTO</span>
                <span className="text-[10px] font-bold text-blue-600 uppercase tracking-[0.2em] mt-1">Enterprise ERP</span>
              </div>
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto py-6 px-3 custom-scrollbar space-y-1">
            {navigation.map((item) => {
              const isActive = currentPage === item.page;
              return (
                <button
                  key={item.name}
                  onClick={() => onNavigate(item.page)}
                  className={`group w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 relative ${
                    isActive
                      ? 'bg-blue-50 text-blue-700 shadow-sm border border-blue-100'
                      : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900 border border-transparent'
                  }`}
                >
                  {isActive && (
                    <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-blue-600 rounded-r-full" />
                  )}
                  <item.icon className={`w-5 h-5 ${isActive ? 'text-blue-600' : 'text-slate-400'}`} />
                  <span className={`text-sm font-bold truncate ${isActive ? 'text-blue-700' : 'text-slate-600'}`}>
                    {item.name}
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-slate-100 bg-slate-50/50 shrink-0">
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 mb-3">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white text-base font-black">{userInitial}</div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-black text-slate-800 truncate leading-none mb-1">{displayName}</p>
                  <p className="text-[10px] text-slate-500 truncate font-medium uppercase tracking-wider">{roleName}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => setShowChangePassword(true)} className="flex items-center justify-center p-2 rounded-lg bg-slate-50 text-slate-400 hover:text-blue-600 border border-slate-100">
                  <KeyRound className="w-4 h-4" />
                </button>
                <button onClick={signOut} className="flex items-center justify-center p-2 rounded-lg bg-slate-50 text-slate-400 hover:text-red-600 border border-slate-100">
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col h-screen min-w-0 overflow-hidden bg-[#F8FAFC]">
        {/* Header */}
        <header className="h-20 bg-white/80 backdrop-blur-md border-b border-slate-200 sticky top-0 z-40 shrink-0 flex items-center px-6 justify-between shadow-sm">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-50 text-slate-500 hover:bg-slate-100 border border-slate-200 active:scale-95 transition-all"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 bg-blue-50 rounded-lg border border-blue-100">
              <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
              <span className="text-[10px] font-black text-blue-700 uppercase tracking-widest">{currentPage.replace('-', ' ')}</span>
            </div>
          </div>

          <div className="flex items-center gap-6">
            <div className="hidden md:block text-right">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-none mb-1">System Status</p>
              <p className="text-xs font-black text-slate-700">
                {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} • {new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
            <div className="h-8 w-px bg-slate-200" />
            <div className="flex items-center gap-3">
              <div className="hidden sm:block text-right font-black uppercase tracking-tighter">
                <p className="text-sm text-slate-800 leading-none">{displayName.split(' ')[0]}</p>
                <p className="text-[10px] text-slate-400">{roleName}</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-600 font-bold border border-slate-200 shadow-sm">
                {userInitial}
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-2 md:p-3 custom-scrollbar relative">
          <div className="w-full min-w-0">
            {children}
          </div>
        </main>
      </div>

      {showChangePassword && (
        <ChangePasswordModal 
          isOpen={showChangePassword} 
          onClose={() => setShowChangePassword(false)} 
        />
      )}
    </div>
  );
}
