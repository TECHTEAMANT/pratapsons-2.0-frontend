import React, { useState, useMemo, useEffect } from 'react';
import ExcelJS from 'exceljs';
// @ts-ignore
import { saveAs } from 'file-saver';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { reportsApi, mastersApi } from '../lib/api';
import { 
  useSalesReport, 
  usePurchaseReport, 
  useInventoryAnalysis, 
  useProfitabilityReport, 
  useVendorProfitabilityReport,
  usePendingPaymentsReport, 
  useCashFlowAnalysis,
  useTopSellingReport,
  useSlowMovingReport,
  useCustomerAnalysisReport,
  useFloorwiseSalesReport,
  useDefectiveStockReport,
  useProductGroupAnalysisReport,
  usePurchaseAnalysisReport,
  useSalesAnalysisReport,
  usePurchaseReturnAnalysisReport,
  useSalesReturnAnalysisReport,
  useAdvanceAnalysisReport,
  useLoyaltyAnalysisReport,
  usePendingDeliveryAnalysisReport,
  useApprovalAnalysisReport,
  useVendorAnalysisReport,
  useDesignAnalysisReport,
  useBarcodeTracer,
  useCustomerCreditReport,
  useCustomerLedger,
  useBarcodeReconciliationReport,
  useStockLedgerReport,
  usePaymentModeReport,
  useTallyPayloadAuditReport
} from '../hooks/useReportHooks';
import { usePermissions } from '../hooks/usePermissions';
import { BarChart3, Package, TrendingDown, DollarSign, FileText, Download, ShoppingCart, Users, TrendingUp, Archive, AlertTriangle, UserCheck, ArrowUp, ArrowDown, PackageX, Banknote, Smartphone, CreditCard, Globe, Ticket, Timer, CheckCircle, Printer, Search, X, Image as ImageIcon, Info, Wallet, Star, ShieldCheck } from 'lucide-react';
import SalesmanReport from './SalesmanReport';
import SalesInvoicePDF from './SalesInvoicePDF';
import WalletLedger from './WalletLedger';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Card, CardHeader, CardTitle, CardContent } from './ui/card';
import SearchableSelect from './ui/searchable-select';
import AdvanceReceiptPrint from './AdvanceReceiptPrint';

interface SortIconProps {
  field: string;
  sortField: string;
  sortDirection: 'asc' | 'desc';
}

const SortIcon = ({ field, sortField, sortDirection }: SortIconProps) => {
  if (sortField !== field) return <ArrowUp className="w-3 h-3 ml-1 opacity-20 group-hover:opacity-50" />;
  return sortDirection === 'asc' 
    ? <ArrowUp className="w-3 h-3 ml-1 text-blue-600" /> 
    : <ArrowDown className="w-3 h-3 ml-1 text-blue-600" />;
};

interface TableSearchInputProps {
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
}

const TableSearchInput = ({ placeholder = 'Search...', value, onChange }: TableSearchInputProps) => (
  <div className="mt-1 px-1">
    <div className="relative group">
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full pl-2 pr-5 py-1 text-[10px] border border-gray-300 rounded focus:border-blue-500 focus:ring-1 focus:ring-blue-200 outline-none font-medium normal-case h-6 bg-white/80 backdrop-blur-sm transition-all"
      />
      {value ? (
        <button 
          onClick={() => onChange('')}
          className="absolute right-1 top-1/2 -translate-y-1/2 text-gray-400 hover:text-red-500 p-0.5"
        >
          <X size={10} strokeWidth={3} />
        </button>
      ) : (
        <Search size={10} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-blue-500" />
      )}
    </div>
  </div>
);

export default function Reports() {
  const { user } = useAuth();
  const { roleName, permissions } = usePermissions();
  const isVendor = roleName === 'Vendor';
  const [activeTab, setActiveTab] = useState<string | null>(null);
  const [startDate, setStartDate] = useState(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [selectedVendor, setSelectedVendor] = useState('');

  // Sync state once role/user is loaded
  useEffect(() => {
    if (roleName) {
      if (!activeTab) setActiveTab(isVendor ? 'vendor-analysis' : 'sales-summary');
      if (isVendor && user?.vendor_id && !selectedVendor) setSelectedVendor(user.vendor_id);
    }
  }, [roleName, user, isVendor, activeTab, selectedVendor]);
  const [selectedFloor, setSelectedFloor] = useState('');
  const [sortField, setSortField] = useState<string>('invoice_date');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [salesPage, setSalesPage] = useState(1);
  const [salesAnalysisPage, setSalesAnalysisPage] = useState(1);
  const [purchasePage, setPurchasePage] = useState(1);
  const [inventoryPage, setInventoryPage] = useState(1);
  const [returnPage, setReturnPage] = useState(1);
  const [barcodeReconPage, setBarcodeReconPage] = useState(1);
  const [stockLedgerPage, setStockLedgerPage] = useState(1);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportTotal, setExportTotal] = useState(0);
  const [exportStatus, setExportStatus] = useState('');
  const [exportFormat, setExportFormat] = useState<'CSV' | 'Excel'>('Excel');
  const [barcodeSearch, setBarcodeSearch] = useState('');
  const [drillingVendor, setDrillingVendor] = useState<{ id: string, name: string } | null>(null);
  const [drillingDesign, setDrillingDesign] = useState<{ design_no: string } | null>(null);
  const [selectedCustomerLedgerId, setSelectedCustomerLedgerId] = useState<string | null>(null);
  const [profitabilityView, setProfitabilityView] = useState<'sales' | 'purchase' | 'vendor'>('sales');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({});
  const [gstViewMode, setGstViewMode] = useState<'net' | 'gross'>('net');
  const [accumulatedSales, setAccumulatedSales] = useState<any[]>([]);
  const [accumulatedPurchases, setAccumulatedPurchases] = useState<any[]>([]);
  const [accumulatedInventory, setAccumulatedInventory] = useState<any[]>([]);
  const [accumulatedReturns, setAccumulatedReturns] = useState<any[]>([]);
  const [accumulatedSalesAnalysis, setAccumulatedSalesAnalysis] = useState<any[]>([]);
  const [accumulatedBarcodeRecon, setAccumulatedBarcodeRecon] = useState<any[]>([]);


  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('desc');
    }
  };

  const handleColumnFilterChange = (column: string, value: string) => {
    setColumnFilters(prev => ({ ...prev, [column]: value }));
  };



  const reportFilters = useMemo(() => ({
    startDate,
    endDate,
    vendorId: selectedVendor,
    floorId: selectedFloor,
    sortField,
    sortDirection,
    page: salesPage,
    limit: 50
  }), [startDate, endDate, selectedVendor, selectedFloor, sortField, sortDirection, salesPage]);

   const { data: salesData, isLoading: isLoadingSales } = useSalesReport({ ...reportFilters, page: salesPage }, !!roleName && activeTab === 'sales-summary' && !isVendor);
   const { data: purchaseData, isLoading: isLoadingPurchases } = usePurchaseReport({ ...reportFilters, page: purchasePage }, !!roleName && activeTab === 'purchase-summary' && !isVendor);
   const { data: inventoryData, isLoading: isLoadingInventory } = useInventoryAnalysis({ 
      ...reportFilters, 
      page: inventoryPage,
      barcode: columnFilters.brc,
      design: columnFilters.dsg,
      productGroup: columnFilters.grp,
      size: columnFilters.isz,
      color: columnFilters.icl
    }, !!roleName && activeTab === 'inventory-analysis' && !isVendor);
   const { data: profitabilityDataRaw, isLoading: isLoadingProfitability } = useProfitabilityReport(reportFilters, profitabilityView, !!roleName && activeTab === 'profitability');
   const { data: pendingPaymentsData, isLoading: isLoadingPendingPayments } = usePendingPaymentsReport(!!roleName && activeTab === 'pending-payments' && !isVendor);
   const { data: cashFlowDataRaw, isLoading: isLoadingCashFlow } = useCashFlowAnalysis(reportFilters, !!roleName && activeTab === 'cash' && !isVendor);
   const { data: topSellingItems = [] } = useTopSellingReport(reportFilters, !!roleName && activeTab === 'top-selling' && !isVendor);
   const { data: slowMovingStock = [] } = useSlowMovingReport(!!roleName && activeTab === 'slow-moving' && !isVendor);
   const { data: customerAnalysis = [] } = useCustomerAnalysisReport(!!roleName && activeTab === 'customer-analysis' && !isVendor);
   const { data: floorwiseSales = [] } = useFloorwiseSalesReport(reportFilters, !!roleName && activeTab === 'floorwise-sales' && !isVendor);
   const { data: defectiveStock = [] } = useDefectiveStockReport(reportFilters, !!roleName && activeTab === 'defective-stock' && !isVendor);
   const { data: productGroupAnalysis = [] } = useProductGroupAnalysisReport(reportFilters, !!roleName && activeTab === 'product-group-analysis' && !isVendor);
   const purchaseAnalysisRaw = usePurchaseAnalysisReport(reportFilters, !!roleName && activeTab === 'purchase-analysis');
   const purchaseAnalysis = purchaseAnalysisRaw.data?.details || [];
   const purchaseAnalysisSummary = purchaseAnalysisRaw.data?.summary || { totalCost: 0, totalMRP: 0, totalItems: 0 };
   const { data: salesAnalysisRaw } = useSalesAnalysisReport({ ...reportFilters, page: salesAnalysisPage }, !!roleName && activeTab === 'sales-analysis' && !isVendor);
   const { data: purchaseReturnAnalysis = [] } = usePurchaseReturnAnalysisReport(reportFilters, !!roleName && activeTab === 'purchase-return-analysis' && !isVendor);
   const { data: salesReturnDataRaw } = useSalesReturnAnalysisReport({ ...reportFilters, page: returnPage }, !!roleName && activeTab === 'sales-return-analysis');
   const { data: advanceAnalysisData } = useAdvanceAnalysisReport(reportFilters, !!roleName && activeTab === 'advance-analysis' && !isVendor);
   const { data: loyaltyAnalysisData } = useLoyaltyAnalysisReport(reportFilters, !!roleName && activeTab === 'loyalty-points' && !isVendor);
   const { data: paymentModeData } = usePaymentModeReport(reportFilters, !!roleName && activeTab === 'payment-mode-report' && !isVendor);
   const { data: tallyPayloadAuditData } = useTallyPayloadAuditReport(reportFilters, !!roleName && activeTab === 'tally-payload-audit' && !isVendor);
   const { data: pendingDeliveries = [] } = usePendingDeliveryAnalysisReport(!!roleName && activeTab === 'pending-delivery-analysis' && !isVendor);
   const { data: approvalAnalysisData } = useApprovalAnalysisReport(reportFilters, !!roleName && activeTab === 'approval-analysis' && !isVendor);
   const { data: vendorAnalysis = [], isLoading: isLoadingVendorAnalysis } = useVendorAnalysisReport(reportFilters, !!roleName && activeTab === 'vendor-analysis');
   const { data: vendorProfitabilityData = [], isLoading: isLoadingVendorProfitability } = useVendorProfitabilityReport(reportFilters, !!roleName && activeTab === 'profitability' && profitabilityView === 'vendor');
   const { data: barcodeHistory = [], isLoading: isLoadingBarcode } = useBarcodeTracer(barcodeSearch, !!roleName && activeTab === 'barcode-tracer');
   const { data: customerCreditsData, isLoading: isLoadingCustomerCredits } = useCustomerCreditReport(reportFilters, !!roleName && activeTab === 'customer-credits' && !isVendor);
   const { data: customerLedgerData } = useCustomerLedger(selectedCustomerLedgerId || '', !!selectedCustomerLedgerId);
   const { data: barcodeReconDataRaw, isLoading: isLoadingBarcodeRecon } = useBarcodeReconciliationReport({ ...reportFilters, page: barcodeReconPage }, !!roleName && activeTab === 'barcode-reconciliation' && !isVendor);
   const { data: stockLedgerDataRaw, isLoading: isLoadingStockLedger } = useStockLedgerReport({ 
      ...reportFilters, 
      page: stockLedgerPage,
      barcode: columnFilters.brc,
      design: columnFilters.dsg,
      productGroup: columnFilters.grp,
      size: columnFilters.isz,
      color: columnFilters.icl
    }, !!roleName && activeTab === 'stock-ledger' && !isVendor);
   const stockLedgerData = stockLedgerDataRaw?.data || [];
   const stockLedgerSummary = stockLedgerDataRaw?.summary || { totalOpening: 0, totalPurchased: 0, totalSalesReturn: 0, totalSold: 0, totalPurchaseReturn: 0, totalClosing: 0 };
   const stockLedgerPagination = stockLedgerDataRaw?.pagination || { page: 1, limit: 50, totalItems: 0, totalPages: 1 };


  // Drill-down hook for specific vendor items
  const { data: vendorItemAnalysis = [], isLoading: isLoadingVendorItems } = useVendorAnalysisReport({
    startDate: reportFilters.startDate,
    endDate: reportFilters.endDate,
    vendorId: drillingVendor?.id || ''
  }, !!drillingVendor);



  const filteredVendorData = useMemo(() => {
    return vendorProfitabilityData.filter((v: any) => 
      !columnFilters['vendor_name'] || 
      v.vendor_name.toLowerCase().includes(columnFilters['vendor_name'].toLowerCase())
    );
  }, [vendorProfitabilityData, columnFilters['vendor_name']]);

  // Drill-down hook for specific design barcode ledger
  const { data: designAnalysisData = [], isLoading: isLoadingDesignAnalysis } = useDesignAnalysisReport({ 
    design_no: drillingDesign?.design_no || '',
    vendorId: selectedVendor 
  }, !!drillingDesign);


  const [vendors, setVendors] = useState<{ id: string, name: string, vendor_code: string }[]>([]);
  const [floors, setFloors] = useState<{ id: string, name: string, floor_code: string }[]>([]);

  // Derived state (backwards compatibility with existing renders)
   const salesSummary = salesData?.summary;
   const salesDetails = accumulatedSales;
   const purchaseSummary = purchaseData?.summary;
   const purchaseDetails = accumulatedPurchases;
   const inventorySummary = inventoryData?.summary;

   const inventoryAnalysis = accumulatedInventory;
   const profitabilityData = profitabilityDataRaw;
   const pendingPayments = pendingPaymentsData?.invoices || [];
   const paymentReceipts = pendingPaymentsData?.receipts || {};
   const cashFlowData = cashFlowDataRaw;
   const salesReturnSummary = salesReturnDataRaw?.summary;
   const salesReturnAnalysis = accumulatedReturns;
   const barcodeReconData = accumulatedBarcodeRecon;
   const salesAnalysisData = accumulatedSalesAnalysis;


   // Accumulation Logic
   useEffect(() => {
     if (salesData?.detailedList) {
       if (salesPage === 1) setAccumulatedSales(salesData.detailedList);
       else setAccumulatedSales(prev => [...prev, ...salesData.detailedList]);
     }
   }, [salesData, salesPage]);

   useEffect(() => {
     if (purchaseData?.detailedList) {
       if (purchasePage === 1) setAccumulatedPurchases(purchaseData.detailedList);
       else setAccumulatedPurchases(prev => [...prev, ...purchaseData.detailedList]);
     }
   }, [purchaseData, purchasePage]);

   useEffect(() => {
     if (inventoryData?.data) {
       if (inventoryPage === 1) setAccumulatedInventory(inventoryData.data);
       else setAccumulatedInventory(prev => [...prev, ...inventoryData.data]);
     }
   }, [inventoryData, inventoryPage]);

   useEffect(() => {
     if (salesReturnDataRaw?.details) {
       if (returnPage === 1) setAccumulatedReturns(salesReturnDataRaw.details);
       else setAccumulatedReturns(prev => [...prev, ...salesReturnDataRaw.details]);
     }
   }, [salesReturnDataRaw, returnPage]);

   useEffect(() => {
     if (barcodeReconDataRaw?.data) {
       if (barcodeReconPage === 1) setAccumulatedBarcodeRecon(barcodeReconDataRaw.data);
       else setAccumulatedBarcodeRecon(prev => [...prev, ...barcodeReconDataRaw.data]);
     }
   }, [barcodeReconDataRaw, barcodeReconPage]);

   useEffect(() => {
     if (salesAnalysisRaw?.data) {
       if (salesAnalysisPage === 1) setAccumulatedSalesAnalysis(salesAnalysisRaw.data);
       else setAccumulatedSalesAnalysis(prev => [...prev, ...salesAnalysisRaw.data]);
     }
   }, [salesAnalysisRaw, salesAnalysisPage]);


   // Reset pages and accumulation when filters change
   useEffect(() => {
     setSalesPage(1);
     setSalesAnalysisPage(1);
     setPurchasePage(1);
     setInventoryPage(1);
     setReturnPage(1);
     setBarcodeReconPage(1);
     setAccumulatedSales([]);
     setAccumulatedPurchases([]);
     setAccumulatedInventory([]);
     setAccumulatedReturns([]);
     setAccumulatedSalesAnalysis([]);
     setAccumulatedBarcodeRecon([]);
   }, [startDate, endDate, selectedVendor, selectedFloor, sortField, sortDirection, columnFilters.brc, columnFilters.dsg, columnFilters.grp, columnFilters.isz, columnFilters.icl]);

  const [inventoryPhotos, setInventoryPhotos] = useState<Record<string, string>>({});
  const fetchPhoto = async (barcode: string) => {
    if (inventoryPhotos[barcode]) return;
    try {
      const res = await reportsApi.getInventoryPhoto(barcode);
      if (res.success && res.data) {
        setInventoryPhotos(prev => ({ ...prev, [barcode]: res.data }));
      }
    } catch (err) {
      console.error('Failed to fetch photo', err);
    }
  };

  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [showAdvancePrint, setShowAdvancePrint] = useState(false);
  const [selectedAdvanceId, setSelectedAdvanceId] = useState<string | null>(null);
  const [pmFilter, setPmFilter] = useState<string>('all');

  const PM_MODES = ['Cash', 'Card', 'UPI', 'Bank', 'Cheque', 'Advance', 'Credit Coupon', 'Exchange', 'Others'] as const;
  const PM_TALLY_MAP: Record<string, string> = {
    Cash: 'Retail Cash', Card: 'Retail Card', UPI: 'Retail UPI',
    Bank: 'Retail Bank Transfer', Cheque: 'Retail Cheque', Advance: 'Retail Advance B2C',
    'Credit Coupon': 'Retail Credit Coupon B2C', Exchange: 'Retail Cash', Others: 'Retail Cash'
  };
  const PM_MODE_COLORS: Record<string, string> = {
    Cash: 'bg-green-100 text-green-700', Card: 'bg-blue-100 text-blue-700',
    UPI: 'bg-purple-100 text-purple-700', Bank: 'bg-indigo-100 text-indigo-700',
    Cheque: 'bg-cyan-100 text-cyan-700',
    Advance: 'bg-amber-100 text-amber-700', 'Credit Coupon': 'bg-orange-100 text-orange-700',
    Exchange: 'bg-teal-100 text-teal-700', Others: 'bg-gray-100 text-gray-700'
  };

  const loading = (
    (activeTab === 'sales-summary' && isLoadingSales) ||
    (activeTab === 'purchase-summary' && isLoadingPurchases) ||
    (activeTab === 'inventory-analysis' && isLoadingInventory) ||
    (activeTab === 'profitability' && (isLoadingProfitability || isLoadingVendorProfitability)) ||
    (activeTab === 'pending-payments' && isLoadingPendingPayments) ||
    (activeTab === 'cash' && isLoadingCashFlow) ||
    (activeTab === 'vendor-analysis' && isLoadingVendorAnalysis) ||
    (activeTab === 'barcode-tracer' && isLoadingBarcode) ||
    (activeTab === 'customer-credits' && isLoadingCustomerCredits) ||
    (activeTab === 'barcode-reconciliation' && isLoadingBarcodeRecon)
  );

  // ─── Filtered Data Logic ──────────────────────────────────────────────────
  const filteredSalesData = useMemo(() => {
    if (!salesDetails) return [];
    return salesDetails.filter((item: any) => {
      const inv = columnFilters.inv?.toLowerCase() || '';
      const cust = columnFilters.cust?.toLowerCase() || '';
      const mob = columnFilters.mob?.toLowerCase() || '';
      return (
        (!inv || (item.invoice_number || '').toLowerCase().includes(inv)) &&
        (!cust || (item.customer_name || '').toLowerCase().includes(cust)) &&
        (!mob || (item.customer_mobile || '').toLowerCase().includes(mob))
      );
    });
  }, [salesDetails, columnFilters]);

  const filteredInventoryData = useMemo(() => {
    if (!inventoryAnalysis) return [];
    return inventoryAnalysis.filter((item: any) => {
      const ivn = columnFilters.ivn?.toLowerCase() || '';
      const brc = columnFilters.brc?.toLowerCase() || '';
      const dsg = columnFilters.dsg?.toLowerCase() || '';
      const grp = columnFilters.grp?.toLowerCase() || '';
      const icl = columnFilters.icl?.toLowerCase() || '';
      const isz = columnFilters.isz?.toLowerCase() || '';
      
      const match = (val: any, filter: string) => {
        if (!filter) return true;
        const sVal = (val || '').toString().toLowerCase();
        const sFilter = filter.toLowerCase();
        if (sFilter === 'unknown') return !val || sVal === 'unknown';
        return sVal.includes(sFilter);
      };

      return (
        match(item.vendorName || item.vendor_name, ivn) &&
        match(item.barcode, brc) &&
        match(item.design_no || item.design, dsg) &&
        match(item.productGroup, grp) &&
        match(item.color, icl) &&
        match(item.size, isz)
      );
    });
  }, [inventoryAnalysis, columnFilters]);

  const filteredVendorAnalysis = useMemo(() => {
    if (!vendorAnalysis) return [];
    return vendorAnalysis.filter((item: any) => {
      const dsg = columnFilters.vdsg?.toLowerCase() || '';
      const col = columnFilters.vcol?.toLowerCase() || '';
      const name = columnFilters.vname?.toLowerCase() || '';
      const sz = columnFilters.vsz?.toLowerCase() || '';
      return (
        (!dsg || (item.design_no || '').toLowerCase().includes(dsg)) &&
        (!col || (item.color_name || '').toLowerCase().includes(col)) &&
        (!name || (item.vendor_name || '').toLowerCase().includes(name)) &&
        (!sz || (item.size_name || '').toLowerCase().includes(sz))
      );
    });
  }, [vendorAnalysis, columnFilters]);

  const filteredPurchaseDetails = useMemo(() => {
    if (!purchaseDetails) return [];
    return purchaseDetails.filter((item: any) => {
      const po = (item.po_number || item.order_number || item.invoice_number || '').toLowerCase();
      const term = columnFilters.po?.toLowerCase() || '';
      const vnd = (item.vendor?.name || item.vendor_name || '').toLowerCase();
      const vterm = columnFilters.pvnd?.toLowerCase() || '';
      return po.includes(term) && vnd.includes(vterm);
    });
  }, [purchaseDetails, columnFilters]);

  const filteredProfitabilityDetails = useMemo(() => {
    const details = profitabilityData?.details || [];
    if (!details.length) return [];
    return details.filter((item: any) => {
      const inv = (item.invoice_number || '').toLowerCase();
      const iterm = columnFilters.pinv?.toLowerCase() || ''; // Assume we add search for inv in profitability
      const vnd = (item.vendor_name || '').toLowerCase();
      const vterm = columnFilters.pvnd?.toLowerCase() || '';
      const bar = (item.barcode || '').toLowerCase();
      const bterm = columnFilters.pbar?.toLowerCase() || '';
      const dsg = (item.design_no || '').toLowerCase();
      const dterm = columnFilters.pdsg?.toLowerCase() || '';
      
      return (
        (!iterm || inv.includes(iterm)) &&
        (!vterm || vnd.includes(vterm)) &&
        (!bterm || bar.includes(bterm)) &&
        (!dterm || dsg.includes(dterm))
      );
    });
  }, [profitabilityData?.details, columnFilters]);

  const filteredSalesReturnAnalysis = useMemo(() => {
    if (!salesReturnAnalysis) return [];
    return salesReturnAnalysis.filter((item: any) => {
      const inv = (item.invoice_number || '').toLowerCase();
      const iterm = columnFilters.rinv?.toLowerCase() || '';
      const rno = (item.return_number || '').toLowerCase();
      const rterm = columnFilters.rno?.toLowerCase() || '';
      const cust = (item.customer_name || '').toLowerCase();
      const cterm = columnFilters.rcust?.toLowerCase() || '';
      
      return (
        (!iterm || inv.includes(iterm)) &&
        (!rterm || rno.includes(rterm)) &&
        (!cterm || cust.includes(cterm))
      );
    });
  }, [salesReturnAnalysis, columnFilters]);

  const filteredPendingPayments = useMemo(() => {
    if (!pendingPayments) return [];
    return pendingPayments.filter((inv: any) => {
      const invNo = (inv.invoice_number || '').toLowerCase();
      const iterm = columnFilters.pinv?.toLowerCase() || '';
      const cust = (inv.customer_name || '').toLowerCase();
      const cterm = columnFilters.pcust?.toLowerCase() || '';
      const mob = (inv.customer_mobile || '').toLowerCase();
      const mterm = columnFilters.pmob?.toLowerCase() || '';
      
      return (
        (!iterm || invNo.includes(iterm)) &&
        (!cterm || cust.includes(cterm)) &&
        (!mterm || mob.includes(mterm))
      );
    });
  }, [pendingPayments, columnFilters]);

  const filteredAdvanceAnalysisData = useMemo(() => {
    if (!advanceAnalysisData?.details) return [];
    return advanceAnalysisData.details.filter((item: any) => {
      const search = (columnFilters.adv_search || '').toLowerCase();
      const cust = (item.customer_name || '').toLowerCase();
      const ord = (item.order_number || '').toLowerCase();
      const mob = (item.customer_mobile || '').toLowerCase();
      const ref = (item.reference_number || '').toLowerCase();
      
      return (
        !search || 
        cust.includes(search) || 
        ord.includes(search) || 
        mob.includes(search) ||
        ref.includes(search)
      );
    });
  }, [advanceAnalysisData?.details, columnFilters.adv_search]);

  const [creditSubTab, setCreditSubTab] = useState<'coupons' | 'advances'>('coupons');
  const [expandedCreditId, setExpandedCreditId] = useState<string | null>(null);

  const filteredCoupons = useMemo(() => {
    if (!customerCreditsData?.coupons) return [];
    return customerCreditsData.coupons.filter((c: any) => {
      const term = columnFilters.cc_search?.toLowerCase() || '';
      return (
        !term || 
        (c.customer_name || '').toLowerCase().includes(term) ||
        (c.customer_mobile || '').includes(term) ||
        (c.coupon_code || '').toLowerCase().includes(term)
      );
    });
  }, [customerCreditsData?.coupons, columnFilters.cc_search]);

  const filteredAdvances = useMemo(() => {
    if (!customerCreditsData?.advances) return [];
    return customerCreditsData.advances.filter((a: any) => {
      const term = columnFilters.cc_search?.toLowerCase() || '';
      return (
        !term || 
        (a.customer_name || '').toLowerCase().includes(term) ||
        (a.customer_mobile || '').includes(term) ||
        (a.receipt_number || '').toLowerCase().includes(term) ||
        (a.sales_order_number || '').toLowerCase().includes(term)
      );
    });
  }, [customerCreditsData?.advances, columnFilters.cc_search]);


  const filteredSalesReturnSummary = useMemo(() => {
    if (!filteredSalesReturnAnalysis.length) return { totalAmount: 0, totalQty: 0, count: 0 };
    return filteredSalesReturnAnalysis.reduce((acc: any, r: any) => ({
      totalAmount: acc.totalAmount + Math.round(Number(r.total_return_amount || 0)),
      totalQty: acc.totalQty + Number(r.total_quantity || 0),
      count: acc.count + 1
    }), { totalAmount: 0, totalQty: 0, count: 0 });
  }, [filteredSalesReturnAnalysis]);

  const filteredProfitabilitySummary = useMemo(() => {
    if (!filteredProfitabilityDetails.length) return { totalRev: 0, totalCost: 0, totalProfit: 0, totalQty: 0 };
    return filteredProfitabilityDetails.reduce((acc: any, item: any) => {
      const rev = Number(item.total_revenue || 0);
      const cost = Number(item.total_cost || 0);
      return {
        totalRev: acc.totalRev + rev,
        totalCost: acc.totalCost + cost,
        totalProfit: acc.totalProfit + (rev - cost),
        totalQty: acc.totalQty + Number(item.quantity || 0)
      };
    }, { totalRev: 0, totalCost: 0, totalProfit: 0, totalQty: 0 });
  }, [filteredProfitabilityDetails]);


  useEffect(() => {
    loadMasterData();
  }, []);

  useEffect(() => {
    if (isVendor && user?.vendor_id) {
      setSelectedVendor(user.vendor_id);
      setActiveTab('vendor-analysis');
    }
  }, [isVendor, user?.vendor_id]);


  async function loadMasterData() {
    try {
      const [vendorsRes, floorsRes] = await Promise.all([
        mastersApi.getVendors(),
        supabase.from('floors').select('*').eq('active', true).order('name'),
      ]);

      setVendors(vendorsRes.data || []);
      setFloors(floorsRes.data || []);
    } catch (err) {
      console.error('Error loading master data:', err);
    }
  }

  const exportToCSV = (filename: string, headers: string[], rows: any[][]) => {
    setExportFormat('CSV');
    setIsExporting(true);
    const escape = (v: any) => {
      const s = String(v ?? '');
      return s.includes(',') || s.includes('"') || s.includes('\n')
        ? `"${s.replace(/"/g, '""')}"`
        : s;
    };
    const csvContent = [headers, ...rows].map(r => r.map(escape).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.URL.revokeObjectURL(url);
    setIsExporting(false);
  };

  const exportToExcelWithImages = async (filename: string, headers: string[], rows: any[][], photoColumnIndex: number = -1) => {
    setExportFormat('Excel');
    setIsExporting(true);
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Report');

    // Add headers
    worksheet.getRow(1).values = headers;
    worksheet.getRow(1).font = { bold: true };
    worksheet.getRow(1).height = 20;

    // Set column widths (rough estimation)
    worksheet.columns = headers.map((h, i) => ({
      header: h,
      key: h,
      width: i === photoColumnIndex ? 50 : 20
    }));

    // Add rows
    for (let i = 0; i < rows.length; i++) {
      const rowData = rows[i];
      const excelRow = worksheet.getRow(i + 2);
      
      // Set values
      excelRow.values = rowData.map((val, idx) => idx === photoColumnIndex ? '' : val);

      // Handle image if photoColumnIndex is valid
      if (photoColumnIndex !== -1 && rowData[photoColumnIndex]) {
        const cellData = rowData[photoColumnIndex].toString();
        if (cellData.startsWith('data:image')) {
          try {
            // Extremely robust way to strip all possible data URL prefixes
            let base64Data = cellData.trim();
            while (base64Data.includes(';base64,')) {
              base64Data = base64Data.split(';base64,')[1];
            }
            
            // Final safety check - if it still has data: prefix, something is wrong
            if (base64Data.startsWith('data:')) {
              base64Data = base64Data.substring(base64Data.indexOf(',') + 1);
            }

            // Remove any trailing commas or garbage if it was an array stringified
            base64Data = base64Data.split(',')[0];
            
            const extension = cellData.includes('png') ? 'png' : 'jpeg';
            
            // Convert Base64 to Uint8Array for the most reliable import
            // Remove any whitespace, newlines, or invalid characters that can break atob
            const cleanedBase64 = base64Data.replace(/[^A-Za-z0-9+/=]/g, "");
            
            const binaryString = window.atob(cleanedBase64);
            const len = binaryString.length;
            const bytes = new Uint8Array(len);
            for (let j = 0; j < len; j++) {
              bytes[j] = binaryString.charCodeAt(j);
            }

            const imageId = workbook.addImage({
              buffer: bytes as any,
              extension: extension as any,
            });
            
            worksheet.addImage(imageId, {
              tl: { col: photoColumnIndex + 0.1, row: i + 1.1 },
              ext: { width: 250, height: 150 } // Use fixed large pixel size
            });
            excelRow.height = 120; // Maintain large row height
          } catch (err) {
            console.error('ExcelJS Image Error:', err);
          }
        }
      }
    }

    const buffer = await workbook.xlsx.writeBuffer();
    saveAs(new Blob([buffer]), filename.replace('.csv', '.xlsx'));
    setIsExporting(false);
  };


  const toggleSort = (field: string) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('desc');
    }
  };

  const downloadInvoice = (invoiceId: string) => {
    setSelectedInvoiceId(invoiceId);
  };


  const getPaymentAmount = (sale: any, mode: string, amountPendingOverride?: number) => {
    const details = sale?.payment_details;
    const finalNet = Number(sale.net_payable || 0);
    const pending = (amountPendingOverride !== undefined) ? amountPendingOverride : Number(sale.amount_pending || 0);
    const totalPaidActual = finalNet - pending;

    if (!details) {
      // Fallback if no details at all but we have payment
      if (totalPaidActual > 0) {
        if (mode === sale?.payment_mode) return totalPaidActual;
        if (!sale?.payment_mode && mode === 'Cash') return totalPaidActual;
      }
      return 0;
    }
    
    let parsedDetails = details;
    if (typeof details === 'string') {
      try {
        parsedDetails = JSON.parse(details);
      } catch (e) {
        console.error('Failed to parse payment_details:', e);
        return 0;
      }
    }

    const detailsArray = Array.isArray(parsedDetails) ? parsedDetails : [];
    
    // Calculate total amount in details
    const totalInDetails = detailsArray.reduce((sum: number, pd: any) => sum + (parseFloat(pd.amount) || 0), 0);
    
    // TRUST THE BACKEND: net_payable and amount_pending are already reconstructed accurately.
    const missingAmount = Math.max(0, totalPaidActual - totalInDetails);

    const amountFromDetails = detailsArray
      .filter(pd => {
        if (mode === 'Online') return pd.mode === 'Online' || pd.mode === 'Bank Transfer';
        if (mode === 'Others') {
          const knownModes = ['Cash', 'Card', 'UPI', 'Online', 'Bank Transfer', 'Exchange', 'Approval', 'Credit Coupon'];
          return !knownModes.includes(pd.mode);
        }
        return pd.mode === mode;
      })
      .reduce((sum, pd) => sum + (parseFloat(pd.amount) || 0), 0);

    // If this is the primary mode and we have missing amount, add it
    let finalAmount = amountFromDetails;
    if (mode === sale?.payment_mode && missingAmount > 0) {
      finalAmount += missingAmount;
    } else if (!sale?.payment_mode && mode === 'Cash' && missingAmount > 0) {
      // Last resort fallback to Cash if no primary mode set
      finalAmount += missingAmount;
    }

    if (mode === 'Approval') {
      return Math.min(finalAmount, pending);
    }
    return finalAmount;
  };

  // For older invoices saved before Credit Coupon auto-sync was added,
  // infer the coupon amount from the billing math if coupon_no is set.
  const getCouponAmountForSale = (sale: any) => {
    const fromDetails = getPaymentAmount(sale, 'Credit Coupon');
    if (fromDetails > 0) return fromDetails;
    if (!sale.coupon_no) return 0;
    // Infer: Total MRP - Discount - loyalty - net_payable = coupon used
    const totalMrp = Number(sale.total_mrp || 0);
    const totalDiscount = Number(sale.total_discount || 0) + Number(sale.voucher_discount || 0);
    const loyalty = Number(sale.loyalty_redemption_amount || 0);
    const netPayable = Number(sale.net_payable || 0);
    const inferred = totalMrp - totalDiscount - loyalty - netPayable;
    return inferred > 0 ? inferred : 0;
  };


  const allTabs = [
    { id: 'sales-summary', name: 'Sales Summary', icon: DollarSign },
    { id: 'sales-analysis', name: 'Sales Analysis (Item Wise)', icon: DollarSign },
    { id: 'barcode-tracer', name: 'Barcode Tracer', icon: Search },
    { id: 'advance-analysis', name: 'Advance Analysis', icon: TrendingUp },
    { id: 'loyalty-points', name: 'Loyalty Points Analysis', icon: Star },
    { id: 'purchase-summary', name: 'Purchase Summary', icon: ShoppingCart },
    { id: 'inventory-analysis', name: 'Inventory Analysis', icon: Package },
    { id: 'profitability', name: 'Profitability', icon: TrendingUp },
    { id: 'top-selling', name: 'Top Selling Items', icon: BarChart3 },
    { id: 'slow-moving', name: 'Slow Moving Stock', icon: Archive },
    { id: 'defective-stock', name: 'Defective Stock', icon: AlertTriangle },
    { id: 'customer-analysis', name: 'Customer Analysis', icon: Users },
    { id: 'customer-credits', name: 'Customer Credits', icon: CreditCard },
    { id: 'floorwise-sales', name: 'Floor-wise Sales', icon: FileText },
    { id: 'pending-payments', name: 'Pending Payments', icon: TrendingDown },
    { id: 'salesman-report', name: 'Salesman Report', icon: UserCheck },
    { id: 'product-group-analysis', name: 'Product Group Analysis', icon: Archive },
    { id: 'purchase-analysis', name: 'Purchase Analysis', icon: TrendingUp },
    { id: 'purchase-return-analysis', name: 'Purchase Return Analysis', icon: PackageX },
    { id: 'sales-return-analysis', name: 'Sales Returns', icon: TrendingDown },
    { id: 'pending-delivery-analysis', name: 'Pending Delivery Analysis', icon: Timer },
    { id: 'approval-analysis', name: 'Approval Analysis', icon: UserCheck },
    { id: 'vendor-analysis', name: 'Vendor Wise Analysis', icon: TrendingUp },
    { id: 'barcode-reconciliation', name: 'Barcode Recon', icon: CheckCircle },
    { id: 'cash', name: 'Cash Report', icon: Banknote },
    { id: 'payment-mode-report', name: 'Payment Mode Report', icon: CreditCard },
    { id: 'tally-payload-audit', name: 'Tally Payload Audit', icon: ShieldCheck },
    { id: 'stock-ledger', name: 'Stock Ledger', icon: BarChart3 },
    { id: 'wallet-ledger', name: 'Wallet Ledger', icon: Wallet },
  ];

  const tabs = isVendor 
    ? allTabs.filter(t => t.id === 'vendor-analysis')
    : allTabs;

  return (
    <div className="p-8">
      <Card className="mb-6">
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div className="flex items-center">
            <BarChart3 className="w-8 h-8 text-blue-600 mr-3" />
            <div>
              <CardTitle>Reports & Analytics</CardTitle>
            </div>
          </div>
        </CardHeader>

        <CardContent>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <div>
            <Label className="mb-2 block">Start Date</Label>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div>
            <Label className="mb-2 block">End Date</Label>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
          {!isVendor && (
            <>
              <div>
                <Label className="mb-2 block">Vendor</Label>
                <SearchableSelect
                  options={vendors}
                  value={selectedVendor}
                  onChange={(val: string) => setSelectedVendor(val)}
                  placeholder="All Vendors"
                  emptyMessage="No vendors found"
                />
              </div>
              <div>
                <Label className="mb-2 block">Floor</Label>
                <select
                  value={selectedFloor}
                  onChange={(e) => setSelectedFloor(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">All Floors</option>
                  {floors.map(f => (
                    <option key={f.id} value={f.id}>{f.name}</option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>

        <div className="flex overflow-x-auto gap-2 pb-2">
          {tabs.map(tab => {
            const Icon = tab.icon;
            return (
              <Button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                variant={activeTab === tab.id ? 'default' : 'outline'}
                className="px-4 py-2 flex items-center whitespace-nowrap"
              >
                <Icon className="w-4 h-4 mr-2" />
                {tab.name}
              </Button>
            );
          })}
        </div>
        </CardContent>
      </Card>
 
      {activeTab === 'barcode-tracer' && (
        <Card className="mb-6 border-blue-200 bg-blue-50/30">
          <CardHeader>
            <CardTitle className="text-xl flex items-center gap-2">
              <Search className="w-5 h-5 text-blue-600" />
              Barcode Tracer (v2)
            </CardTitle>
            <p className="text-sm text-gray-600">Scan or type a barcode to see its entire sales history across all invoices.</p>
          </CardHeader>
          <CardContent>
            <div className="flex gap-4 max-w-md">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
                <Input
                  placeholder="Scan or type barcode (e.g. 00000445)"
                  className="pl-10"
                  value={barcodeSearch}
                  onChange={(e) => setBarcodeSearch(e.target.value)}
                  autoFocus
                />
              </div>
            </div>

            {isLoadingBarcode && (
              <div className="py-8 text-center text-gray-500">Searching history...</div>
            )}

            {!isLoadingBarcode && barcodeSearch && barcodeHistory.length === 0 && (
              <div className="py-8 text-center text-gray-500 bg-white rounded-lg border border-dashed border-gray-300 mt-4">
                No sales record found for barcode <span className="font-bold">"{barcodeSearch}"</span> in any invoice.
              </div>
            )}

            {!isLoadingBarcode && barcodeHistory.length > 0 && (
              <div className="mt-6 bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                <table className="w-full text-left">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="px-6 py-4 text-sm font-bold text-gray-700">Invoice No</th>
                      <th className="px-6 py-4 text-sm font-bold text-gray-700">Date</th>
                      <th className="px-6 py-4 text-sm font-bold text-gray-700">Customer</th>
                      <th className="px-6 py-4 text-sm font-bold text-gray-700">Salesman</th>
                      <th className="px-6 py-4 text-sm font-bold text-gray-700">Created By</th>
                      <th className="px-6 py-4 text-sm font-bold text-gray-700 text-right">Selling Price</th>
                      <th className="px-6 py-4 text-sm font-bold text-gray-700">Status</th>
                      <th className="px-6 py-4 text-sm font-bold text-gray-700 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {barcodeHistory.map((record: any) => (
                      <tr key={record.id} className="hover:bg-blue-50/50 transition-colors">
                        <td className="px-6 py-4 font-mono text-blue-600 font-bold">{record.invoice?.invoice_number}</td>
                        <td className="px-6 py-4 text-sm text-gray-600">
                          {new Date(record.invoice?.invoice_date).toLocaleDateString()}
                        </td>
                        <td className="px-6 py-4 text-sm">
                          <div className="font-medium text-gray-900">{record.invoice?.customer_name}</div>
                          <div className="text-xs text-gray-500">{record.invoice?.customer_mobile}</div>
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-600">
                          {record.invoice?.salesman ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-800 border border-blue-100">
                              {record.invoice.salesman.salesman_code || record.invoice.salesman.name}
                            </span>
                          ) : record.invoice?.salesman_id ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800">
                              ID: {record.invoice.salesman_id.split('-')[0]}
                            </span>
                          ) : '-'}
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-600">
                          {record.invoice?.creator ? (
                            <span className="font-medium text-gray-900">{record.invoice.creator.name}</span>
                          ) : record.invoice?.created_by ? (
                            <span className="text-xs text-gray-500">ID: {record.invoice.created_by.split('-')[0]}</span>
                          ) : 'System'}
                        </td>
                        <td className="px-6 py-4 text-sm font-bold text-gray-900 text-right">
                          ₹{Number(record.selling_price || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="px-6 py-4 text-sm capitalize">
                          <span className={`px-2 py-1 rounded-full text-xs ${
                            record.invoice?.payment_status === 'paid' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                          }`}>
                            {record.invoice?.payment_status}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => downloadInvoice(record.invoice_id)}
                            className="text-blue-600 border-blue-200 hover:bg-blue-50"
                          >
                            <Printer className="w-4 h-4 mr-2" />
                            Print
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {loading && (
        <div className="text-center py-12">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
          <p className="mt-4 text-gray-600">Loading report data...</p>
        </div>
      )}

      {!loading && activeTab === 'sales-analysis' && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-2xl font-bold text-gray-800">Sales Analysis (Item Wise)</h3>
            <Button
              onClick={async () => {
                if (isExporting) return;
                setExportFormat('CSV');
                setExportStatus('Fetching data...');
                setIsExporting(true);
                try {
                  const res = await reportsApi.salesAnalysis({ 
                    startDate, endDate, vendorId: selectedVendor, floorId: selectedFloor, exportMode: true 
                  });
                  const allData = res.data?.data || [];
                  const headers = ['Type', 'Document No', 'Date', 'Item Code', 'Barcode Alias', 'Design', 'Quantity', 'MRP', 'Cost', 'Discount', 'Vendor Name', 'Product Group', 'Color', 'Size'];
                  const rows = allData.map((item: any) => [
                    item.type,
                    item.document_number,
                    new Date(item.document_date).toLocaleDateString(),
                    item.itemCode || item.barcode_8digit,
                    item.barcode_alias || item.barcode_structured,
                    item.design || item.design_no,
                    item.quantity,
                    item.mrp,
                    item.cost,
                    item.discount,
                    item.vendorName || item.vendor_name,
                    item.productGroup || item.product_group,
                    item.color,
                    item.size
                  ]);
                  exportToCSV(`Sales_Analysis_Item_Wise_${startDate}_to_${endDate}.csv`, headers, rows);
                } catch (err) {
                  console.error('Export failed:', err);
                  alert('Export failed. Please try again.');
                } finally {
                  setIsExporting(false);
                }
              }}
              disabled={isExporting}
              className="bg-green-600 hover:bg-green-700"
            >
              <Download className={`w-4 h-4 mr-2 ${isExporting ? 'animate-bounce' : ''}`} />
              {isExporting ? 'Preparing CSV...' : 'Export to CSV'}
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Type</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Document No</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Date</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Item Code</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Design</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600 uppercase tracking-wider">Qty</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600 uppercase tracking-wider">MRP</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600 uppercase tracking-wider">Cost</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Vendor</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Group</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {salesAnalysisData.map((item: any, idx: number) => (
                  <tr key={idx} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 text-sm">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${item.type === 'SALE' ? 'bg-blue-100 text-blue-800' : 'bg-red-100 text-red-800'}`}>
                        {item.type}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">{item.document_number}</td>
                    <td className="px-4 py-3 text-sm text-gray-500">{new Date(item.document_date).toLocaleDateString()}</td>
                    <td className="px-4 py-3 text-sm font-mono text-gray-600">{item.itemCode}</td>
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">{item.design}</td>
                    <td className={`px-4 py-3 text-sm text-right font-medium ${item.quantity < 0 ? 'text-red-600' : 'text-gray-900'}`}>{item.quantity}</td>
                    <td className="px-4 py-3 text-sm text-right text-gray-900">₹{item.mrp?.toLocaleString()}</td>
                    <td className="px-4 py-3 text-sm text-right text-gray-900">₹{item.cost?.toLocaleString()}</td>
                    <td className="px-4 py-3 text-sm text-gray-600 truncate max-w-[150px]">{item.vendorName}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">{item.productGroup}</td>
                  </tr>
                ))}
                {salesAnalysisData.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-gray-500">
                      No sales or returns found for the selected period.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          
          {salesAnalysisRaw?.pagination?.totalPages > salesAnalysisPage && (
            <div className="mt-4 flex justify-center">
              <Button onClick={() => setSalesAnalysisPage(p => p + 1)} variant="outline">
                Load More
              </Button>
            </div>
          )}
        </div>
      )}

      {!loading && activeTab === 'sales-summary' && salesSummary && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-2xl font-bold text-gray-800">Sales Summary</h3>
            <Button
              onClick={async () => {
                if (isExporting) return;
                console.log('Initiating Sales Summary CSV Export [v2]');
                setExportFormat('CSV');
                setExportStatus('Fetching data...');
                setIsExporting(true);
                try {
                  // Fetch FULL data for export
                  const res = await reportsApi.sales({ 
                    ...reportFilters, 
                    exportMode: true 
                  });
                  const fullData = res.data.detailedList || [];
                  
                  const headers = [
                    'Invoice #', 'Date', 'Customer', 'Mobile', 'Salesman', 'Qty', 'MRP', 'Discount', 'Special Disc', 'Loyalty', 'Other Charges', 'GST', 'Net Amount', 'Pending', 'Cash', 'UPI', 'Card', 'Online', 'Advance', 'Coupon', 'Exch', 'Other', 'Return', 'Status'
                  ];
                  const rows = fullData.map((sale: any) => [
                    sale.invoice_number,
                    new Date(sale.invoice_date).toLocaleDateString(),
                    sale.customer_name,
                    sale.customer_mobile,
                    sale.salesman_name_display || sale.salesman?.name || '-',
                    sale.total_quantity || 0,
                    sale.total_mrp || 0,
                    Math.max(Number(sale.total_discount || 0), Number(sale.voucher_discount || 0)),
                    sale.special_discount || 0,
                    sale.loyalty_redemption_amount || 0,
                    sale.additional_charges_total || 0,
                    sale.total_gst || 0,
                    sale.net_payable || 0,
                    sale.amount_pending || 0,
                    sale.payment_breakdown?.Cash ?? 0,
                    sale.payment_breakdown?.UPI ?? 0,
                    sale.payment_breakdown?.Card ?? 0,
                    sale.payment_breakdown?.Online ?? 0,
                    sale.payment_breakdown?.Advance ?? 0,
                    sale.payment_breakdown?.['Credit Coupon'] ?? 0,
                    sale.payment_breakdown?.Exchange ?? 0,
                    sale.payment_breakdown?.Others ?? 0,
                    sale.return_credit || 0,
                    sale.payment_status
                  ]);
                  exportToCSV(`sales-summary-${startDate}-to-${endDate}.csv`, headers, rows);
                } catch (err) {
                  console.error('Export failed:', err);
                  alert('Export failed. Please try again.');
                } finally {
                  setIsExporting(false);
                }
              }}
              disabled={isExporting}
              className="px-4 py-2 flex items-center bg-green-600 hover:bg-green-700 text-white shadow-md rounded-lg transition-all"
            >
              <Download className={`w-4 h-4 mr-2 ${isExporting ? 'animate-bounce' : ''}`} />
              {isExporting ? 'Preparing CSV...' : 'CSV Download'}
            </Button>
          </div>

          
          {salesSummary.paymentBreakdown && (
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-2 mb-6">
              <div className="bg-emerald-50 p-2 rounded-lg border border-emerald-100 text-center flex flex-col justify-center min-h-[80px] relative overflow-hidden group hover:shadow-md transition-shadow">
                <div className="absolute -right-1 -top-1 opacity-10 group-hover:opacity-20 transition-opacity">
                  <Banknote size={40} />
                </div>
                <p className="text-[10px] text-emerald-600 font-extrabold uppercase tracking-tight mb-1 relative z-10">Cash</p>
                <p className="text-base font-bold text-emerald-800 tabular-nums truncate relative z-10" title={salesSummary.paymentBreakdown.Cash.toLocaleString('en-IN')}>₹{salesSummary.paymentBreakdown.Cash.toLocaleString('en-IN')}</p>
              </div>
              <div className="bg-purple-50 p-2 rounded-lg border border-purple-100 text-center flex flex-col justify-center min-h-[80px] relative overflow-hidden group hover:shadow-md transition-shadow">
                <div className="absolute -right-1 -top-1 opacity-10 group-hover:opacity-20 transition-opacity">
                  <Smartphone size={40} />
                </div>
                <p className="text-[10px] text-purple-600 font-extrabold uppercase tracking-tight mb-1 relative z-10">UPI</p>
                <p className="text-base font-bold text-purple-800 tabular-nums truncate relative z-10" title={salesSummary.paymentBreakdown.UPI.toLocaleString('en-IN')}>₹{salesSummary.paymentBreakdown.UPI.toLocaleString('en-IN')}</p>
              </div>
              <div className="bg-indigo-50 p-2 rounded-lg border border-indigo-100 text-center flex flex-col justify-center min-h-[80px] relative overflow-hidden group hover:shadow-md transition-shadow">
                <div className="absolute -right-1 -top-1 opacity-10 group-hover:opacity-20 transition-opacity">
                  <CreditCard size={40} />
                </div>
                <p className="text-[10px] text-indigo-600 font-extrabold uppercase tracking-tight mb-1 relative z-10">Card</p>
                <p className="text-base font-bold text-indigo-800 tabular-nums truncate relative z-10" title={salesSummary.paymentBreakdown.Card.toLocaleString('en-IN')}>₹{salesSummary.paymentBreakdown.Card.toLocaleString('en-IN')}</p>
              </div>
              <div className="bg-cyan-50 p-2 rounded-lg border border-cyan-100 text-center flex flex-col justify-center min-h-[80px] relative overflow-hidden group hover:shadow-md transition-shadow">
                <div className="absolute -right-1 -top-1 opacity-10 group-hover:opacity-20 transition-opacity">
                  <Globe size={40} />
                </div>
                <p className="text-[10px] text-cyan-600 font-extrabold uppercase tracking-tight mb-1 relative z-10">Online</p>
                <p className="text-base font-bold text-cyan-800 tabular-nums truncate relative z-10" title={salesSummary.paymentBreakdown.Online.toLocaleString('en-IN')}>₹{salesSummary.paymentBreakdown.Online.toLocaleString('en-IN')}</p>
              </div>
              <div className="bg-yellow-50 p-2 rounded-lg border border-yellow-100 text-center flex flex-col justify-center min-h-[80px] relative overflow-hidden group hover:shadow-md transition-shadow">
                <div className="absolute -right-1 -top-1 opacity-10 group-hover:opacity-20 transition-opacity">
                  <Banknote size={40} />
                </div>
                <p className="text-[10px] text-yellow-600 font-extrabold uppercase tracking-tight mb-1 relative z-10">Advance</p>
                <p className="text-base font-bold text-yellow-800 tabular-nums truncate relative z-10" title={(salesSummary.paymentBreakdown.Advance || 0).toLocaleString('en-IN')}>₹{(salesSummary.paymentBreakdown.Advance || 0).toLocaleString('en-IN')}</p>
              </div>
              <div className="bg-blue-50 p-2 rounded-lg border border-blue-100 text-center flex flex-col justify-center min-h-[80px] relative overflow-hidden group hover:shadow-md transition-shadow">
                <div className="absolute -right-1 -top-1 opacity-10 group-hover:opacity-20 transition-opacity">
                  <Ticket size={40} />
                </div>
                <p className="text-[10px] text-blue-600 font-extrabold uppercase tracking-tight mb-1 relative z-10">Cupon/Exch</p>
                <p className="text-base font-bold text-blue-800 tabular-nums truncate relative z-10" title={((salesSummary.paymentBreakdown['Credit Coupon'] || 0) + (salesSummary.paymentBreakdown['Exchange'] || 0)).toLocaleString('en-IN')}>₹{((salesSummary.paymentBreakdown['Credit Coupon'] || 0) + (salesSummary.paymentBreakdown['Exchange'] || 0)).toLocaleString('en-IN')}</p>
              </div>
              <div className="bg-pink-50 p-2 rounded-lg border border-pink-100 text-center flex flex-col justify-center min-h-[80px] relative overflow-hidden group hover:shadow-md transition-shadow">
                <div className="absolute -right-1 -top-1 opacity-10 group-hover:opacity-20 transition-opacity">
                  <Timer size={40} />
                </div>
                <p className="text-[10px] text-pink-600 font-extrabold uppercase tracking-tight mb-1 relative z-10">Approval</p>
                <p className="text-base font-bold text-pink-800 tabular-nums truncate relative z-10" title={salesSummary.paymentBreakdown.Approval.toLocaleString('en-IN')}>₹{salesSummary.paymentBreakdown.Approval.toLocaleString('en-IN')}</p>
              </div>
              <div className="bg-red-50 p-2 rounded-lg border border-red-100 text-center flex flex-col justify-center min-h-[80px] relative overflow-hidden group hover:shadow-md transition-shadow cursor-help">
                <div className="absolute -right-1 -top-1 opacity-10 group-hover:opacity-20 transition-opacity">
                  <AlertTriangle size={40} />
                </div>
                <p className="text-[10px] text-red-600 font-extrabold uppercase tracking-tight mb-1 relative z-10">Pending</p>
                <p className="text-base font-bold text-red-800 tabular-nums truncate relative z-10" title={(salesSummary.totalPending || 0).toLocaleString('en-IN')}>₹{(salesSummary.totalPending || 0).toLocaleString('en-IN')}</p>
              </div>
              <div className="bg-gray-50 p-2 rounded-lg border border-gray-200 text-center flex flex-col justify-center min-h-[80px] relative overflow-hidden group hover:shadow-md transition-shadow">
                <div className="absolute -right-1 -top-1 opacity-10 group-hover:opacity-20 transition-opacity">
                  <Archive size={40} />
                </div>
                <p className="text-[10px] text-gray-600 font-extrabold uppercase tracking-tight mb-1 relative z-10">Returns</p>
                <p className="text-base font-bold text-gray-800 tabular-nums truncate relative z-10" title={(salesSummary.totalReturns || 0).toLocaleString('en-IN')}>₹{(salesSummary.totalReturns || 0).toLocaleString('en-IN')}</p>
              </div>
              <div className="bg-orange-100 p-2 rounded-lg border border-orange-200 text-center flex flex-col justify-center shadow min-h-[80px] relative overflow-hidden group hover:shadow-md transition-shadow">
                <div className="absolute -right-1 -top-1 opacity-10 group-hover:opacity-20 transition-opacity">
                  <CheckCircle size={40} />
                </div>
                <p className="text-[10px] text-orange-700 font-extrabold uppercase tracking-tight mb-1 relative z-10">Received</p>
                <p className="text-base font-bold text-orange-900 tabular-nums truncate relative z-10" title={(
                  (salesSummary.paymentBreakdown.Cash || 0) + 
                  (salesSummary.paymentBreakdown.UPI || 0) + 
                  (salesSummary.paymentBreakdown.Card || 0) + 
                  (salesSummary.paymentBreakdown.Online || 0) + 
                  (salesSummary.paymentBreakdown.Advance || 0) + 
                  (salesSummary.paymentBreakdown['Credit Coupon'] || 0) + 
                  (salesSummary.paymentBreakdown['Exchange'] || 0) + 
                  (salesSummary.paymentBreakdown['Others'] || 0) +
                  (salesSummary.paymentBreakdown['Return Credit'] || 0)
                ).toLocaleString('en-IN')}>₹{(
                  (salesSummary.paymentBreakdown.Cash || 0) + 
                  (salesSummary.paymentBreakdown.UPI || 0) + 
                  (salesSummary.paymentBreakdown.Card || 0) + 
                  (salesSummary.paymentBreakdown.Online || 0) + 
                  (salesSummary.paymentBreakdown.Advance || 0) + 
                  (salesSummary.paymentBreakdown['Credit Coupon'] || 0) + 
                  (salesSummary.paymentBreakdown['Exchange'] || 0) + 
                  (salesSummary.paymentBreakdown['Others'] || 0) +
                  (salesSummary.paymentBreakdown['Return Credit'] || 0)
                ).toLocaleString('en-IN')}</p>
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
            <div className="bg-gradient-to-br from-green-500 to-emerald-700 p-5 rounded-xl text-white shadow-lg overflow-hidden relative">
              <div className="relative z-10">
                <p className="text-sm font-medium opacity-80 uppercase tracking-tight">Total Sales</p>
                <p className="text-2xl font-black mt-1 leading-none tabular-nums break-words">₹{salesSummary.totalSales.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
              </div>
              <div className="absolute -right-4 -bottom-4 opacity-10">
                <div className="w-24 h-24 rounded-full border-8 border-white"></div>
              </div>
            </div>
            <div className="bg-gradient-to-br from-blue-500 to-cyan-700 p-5 rounded-xl text-white shadow-lg overflow-hidden relative">
              <div className="relative z-10">
                <p className="text-sm font-medium opacity-80 uppercase tracking-tight">Invoice Count</p>
                <p className="text-3xl font-black mt-1 leading-none tabular-nums">{salesSummary.invoiceCount}</p>
              </div>
              <div className="absolute -right-4 -bottom-4 opacity-10">
                <div className="w-24 h-24 rounded-full border-8 border-white"></div>
              </div>
            </div>
            <div className="bg-gradient-to-br from-orange-500 to-red-700 p-5 rounded-xl text-white shadow-lg overflow-hidden relative">
              <div className="relative z-10">
                <p className="text-sm font-medium opacity-80 uppercase tracking-tight">Avg Invoice Value</p>
                <p className="text-2xl font-black mt-1 leading-none tabular-nums break-words">₹{salesSummary.avgInvoiceValue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
              </div>
              <div className="absolute -right-4 -bottom-4 opacity-10">
                <div className="w-24 h-24 rounded-full border-8 border-white"></div>
              </div>
            </div>
            <div className="bg-gradient-to-br from-yellow-500 to-amber-700 p-5 rounded-xl text-white shadow-lg overflow-hidden relative">
              <div className="relative z-10">
                <p className="text-sm font-medium opacity-80 uppercase tracking-tight">Total Items Sold</p>
                <p className="text-3xl font-black mt-1 leading-none tabular-nums">{salesSummary.totalQuantity || 0}</p>
              </div>
              <div className="absolute -right-4 -bottom-4 opacity-10">
                <div className="w-24 h-24 rounded-full border-8 border-white"></div>
              </div>
            </div>
            <div className="bg-gradient-to-br from-purple-500 to-indigo-700 p-5 rounded-xl text-white shadow-lg overflow-hidden relative">
              <div className="relative z-10">
                <p className="text-sm font-medium opacity-80 uppercase tracking-tight">Items on Approval</p>
                <p className="text-3xl font-black mt-1 leading-none tabular-nums">{salesSummary.approvalItemCount || 0}</p>
              </div>
              <div className="absolute -right-4 -bottom-4 opacity-10">
                <div className="w-24 h-24 rounded-full border-8 border-white"></div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="border-2 border-gray-200 rounded-lg p-4">
              <h4 className="font-bold text-gray-700 mb-3">Financial Breakdown</h4>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-gray-600">Total MRP:</span>
                  <span className="font-semibold">₹{(Number(salesSummary?.totalMRP) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Total Discount:</span>
                  <span className="font-semibold text-red-600">-₹{(Number(salesSummary?.totalDiscount) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                </div>
                {(Number(salesSummary?.totalVoucher) || 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-600 text-purple-600">Voucher Discount:</span>
                    <span className="font-semibold text-purple-600">-₹{(Number(salesSummary?.totalVoucher) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                  </div>
                )}
                {(Number(salesSummary?.totalSpecialDiscount) || 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-600 text-purple-600 font-bold">Special Discount:</span>
                    <span className="font-semibold text-purple-600">-₹{(Number(salesSummary?.totalSpecialDiscount) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                  </div>
                )}
                {(Number(salesSummary?.totalLoyalty) || 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-600 text-orange-600 font-bold">Loyalty Redemption:</span>
                    <span className="font-semibold text-orange-600">-₹{(Number(salesSummary?.totalLoyalty) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                  </div>
                )}
                <div className="flex justify-between border-t pt-1 mt-1">
                  <span className="text-gray-600 font-bold">Taxable Value:</span>
                  <span className="font-bold">₹{(Number(salesSummary?.taxableValue) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                </div>
                {(Number(salesSummary?.additionalCharges) || 0) > 0 && (
                   <div className="flex justify-between">
                     <span className="text-teal-600 font-bold">Other Charges:</span>
                     <span className="font-semibold text-teal-600">+₹{(Number(salesSummary?.additionalCharges) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                   </div>
                 )}
                <div className="flex justify-between">
                  <span className="text-gray-600">Total GST:</span>
                  <span className="font-semibold">₹{(Number(salesSummary?.totalGST) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                </div>
                <div className="flex justify-between border-t-2 border-red-100 pt-2 mt-2">
                  <span className="text-red-600 font-bold">Total Pending:</span>
                  <span className="font-bold text-red-700">₹{(Number(salesSummary?.totalPending) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                </div>
              </div>
            </div>

            <div className="border-2 border-gray-200 rounded-lg p-4">
              <h4 className="font-bold text-gray-700 mb-3">GST Breakdown</h4>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-gray-600">CGST @ 2.5%:</span>
                  <span className="font-semibold">₹{salesSummary.cgst_5.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">SGST @ 2.5%:</span>
                  <span className="font-semibold">₹{salesSummary.sgst_5.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">CGST @ 9%:</span>
                  <span className="font-semibold">₹{salesSummary.cgst_18.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">SGST @ 9%:</span>
                  <span className="font-semibold">₹{salesSummary.sgst_18.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                </div>
                {(Number(salesSummary?.additionalChargesGST) || 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-teal-600 font-bold">GST on Other Charges:</span>
                    <span className="font-semibold text-teal-600">₹{(Number(salesSummary.additionalChargesGST) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                  </div>
                )}
                <div className="flex justify-between border-t pt-1 mt-1">
                  <span className="text-gray-700 font-bold">Total GST (incl. charges):</span>
                  <span className="font-bold">₹{(
                    salesSummary.cgst_5 + salesSummary.sgst_5 +
                    salesSummary.cgst_18 + salesSummary.sgst_18 +
                    (Number(salesSummary?.additionalChargesGST) || 0)
                  ).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8">
            <h4 className="text-xl font-bold text-gray-800 mb-4">Detailed Sales Records</h4>
            <div className="overflow-auto max-h-[600px] border border-gray-100 rounded-xl shadow-sm">
              <table className="w-full border-collapse">
                <thead className="sticky top-0 z-10 bg-gray-100/95 backdrop-blur-sm shadow-sm">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">
                      <button onClick={() => toggleSort('invoice_number')} className="flex items-center gap-1 hover:text-blue-600">
                        Invoice
                        {sortField === 'invoice_number' && (sortDirection === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                      </button>
                      <TableSearchInput placeholder="Inv #" value={columnFilters['inv'] || ''} onChange={(val) => handleColumnFilterChange('inv', val)} />
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">
                      <button onClick={() => toggleSort('invoice_date')} className="flex items-center gap-1 hover:text-blue-600">
                        Date
                        {sortField === 'invoice_date' && (sortDirection === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                      </button>
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">
                      <button onClick={() => toggleSort('customer_name')} className="flex items-center gap-1 hover:text-blue-600">
                        Customer
                        {sortField === 'customer_name' && (sortDirection === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                      </button>
                      <TableSearchInput placeholder="Name" value={columnFilters['cust'] || ''} onChange={(val) => handleColumnFilterChange('cust', val)} />
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">
                      <span>Mobile</span>
                      <TableSearchInput placeholder="Mobile" value={columnFilters['mob'] || ''} onChange={(val) => handleColumnFilterChange('mob', val)} />
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Salesman</th>
                    <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Qty</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">
                      <button onClick={() => toggleSort('total_mrp')} className="flex items-center gap-1 hover:text-blue-600 ml-auto">
                        MRP
                        {sortField === 'total_mrp' && (sortDirection === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Discount</th>
                    <th className="px-4 py-3 text-right text-purple-600 text-xs font-bold uppercase">Special Disc</th>
                    <th className="px-4 py-3 text-right text-orange-600 text-xs font-bold uppercase">Loyalty</th>
                    <th className="px-4 py-3 text-right text-teal-600 text-xs font-bold uppercase">Oth.Chg</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">GST</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">
                      <button onClick={() => toggleSort('net_payable')} className="flex items-center gap-1 hover:text-blue-600 ml-auto">
                        Net Amount
                        {sortField === 'net_payable' && (sortDirection === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-red-600 uppercase">
                      <button onClick={() => toggleSort('amount_pending')} className="flex items-center gap-1 hover:text-red-700 ml-auto">
                        Pending
                        {sortField === 'amount_pending' && (sortDirection === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                      </button>
                    </th>
                    <th className="px-1 py-3 text-right text-[10px] font-bold text-gray-600 uppercase">Cash</th>
                    <th className="px-1 py-3 text-right text-[10px] font-bold text-gray-600 uppercase">UPI</th>
                    <th className="px-1 py-3 text-right text-[10px] font-bold text-gray-600 uppercase">Card</th>
                    <th className="px-1 py-3 text-right text-[10px] font-bold text-gray-600 uppercase">Online</th>
                    <th className="px-1 py-3 text-right text-[10px] font-bold text-yellow-600 uppercase">Advance</th>
                    <th className="px-1 py-3 text-right text-[10px] font-bold text-blue-600 uppercase">Coupon</th>
                    <th className="px-1 py-3 text-right text-[10px] font-bold text-indigo-600 uppercase">Exch</th>
                    <th className="px-1 py-3 text-right text-[10px] font-bold text-gray-500 uppercase">Other</th>
                    <th className="px-1 py-3 text-right text-[10px] font-bold text-red-500 uppercase">Return</th>
                    <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Payment</th>
                    <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {filteredSalesData.map((sale: any) => (
                    <tr key={sale.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 font-semibold text-sm">{sale.invoice_number}</td>
                      <td className="px-4 py-3 text-sm">{new Date(sale.invoice_date).toLocaleDateString()}</td>
                      <td className="px-4 py-3 text-sm">{sale.customer_name}</td>
                      <td className="px-4 py-3 text-sm">{sale.customer_mobile}</td>
                      <td className="px-4 py-3 text-sm font-medium text-blue-700">
                        {sale.salesman_name_display || sale.salesman?.name || '-'}
                      </td>
                      <td className="px-4 py-3 text-sm text-center font-bold">{sale.total_qty || sale.total_quantity || 0}</td>
                      <td className="px-4 py-3 text-right">₹{Number(sale.gross_mrp || sale.total_mrp || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      <td className="px-4 py-3 text-right text-red-600">
                        ₹{(Math.max(Number(sale.base_discount || sale.total_discount || 0), Number(sale.voucher_discount || 0))).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-4 py-3 text-right text-purple-600 font-semibold text-sm">
                        {Number(sale.special_discount || 0) > 0 ? `₹${Number(sale.special_discount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '-'}
                      </td>
                      <td className="px-4 py-3 text-right text-orange-600 font-semibold text-sm">
                        {Number(sale.loyalty_redemption_amount || 0) > 0 ? `₹${Number(sale.loyalty_redemption_amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '-'}
                      </td>
                      <td className="px-4 py-3 text-right text-teal-600 font-semibold text-sm">
                        {Number(sale.additional_charges_total || 0) > 0 ? `₹${Number(sale.additional_charges_total).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '-'}
                      </td>
                      <td className="px-4 py-3 text-right">₹{Number(sale.total_gst || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      <td className="px-4 py-3 text-right font-bold text-green-600">
                        ₹{Number(sale.net_payable || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-red-600 bg-red-50/50 text-xs">
                         ₹{Number(sale.amount_pending || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-1 py-3 text-right text-[11px] text-gray-600 whitespace-nowrap">₹{(sale.payment_breakdown?.Cash ?? getPaymentAmount(sale, 'Cash')).toLocaleString('en-IN')}</td>
                      <td className="px-1 py-3 text-right text-[11px] text-gray-600 whitespace-nowrap">₹{(sale.payment_breakdown?.UPI ?? getPaymentAmount(sale, 'UPI')).toLocaleString('en-IN')}</td>
                      <td className="px-1 py-3 text-right text-[11px] text-gray-600 whitespace-nowrap">₹{(sale.payment_breakdown?.Card ?? getPaymentAmount(sale, 'Card')).toLocaleString('en-IN')}</td>
                      <td className="px-1 py-3 text-right text-[11px] text-gray-600 whitespace-nowrap">₹{(sale.payment_breakdown?.Online ?? getPaymentAmount(sale, 'Online')).toLocaleString('en-IN')}</td>
                      <td className="px-1 py-3 text-right text-[11px] text-yellow-600 font-bold whitespace-nowrap">₹{(sale.payment_breakdown?.Advance ?? 0).toLocaleString('en-IN')}</td>
                      <td className="px-1 py-3 text-right text-[11px] text-blue-600 font-bold whitespace-nowrap">₹{(sale.payment_breakdown?.['Credit Coupon'] ?? getCouponAmountForSale(sale)).toLocaleString('en-IN')}</td>
                      <td className="px-1 py-3 text-right text-[11px] text-indigo-600 font-bold whitespace-nowrap">₹{(sale.payment_breakdown?.Exchange ?? getPaymentAmount(sale, 'Exchange')).toLocaleString('en-IN')}</td>
                      <td className="px-1 py-3 text-right text-[11px] text-gray-500 whitespace-nowrap">₹{(sale.payment_breakdown?.Others ?? getPaymentAmount(sale, 'Others')).toLocaleString('en-IN')}</td>
                      <td className="px-1 py-3 text-right text-[11px] text-red-500 font-bold whitespace-nowrap">₹{(sale.return_credit || 0).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex flex-col gap-1 items-center">
                          {sale.payment_status === 'paid' ? (
                            <span className="bg-green-100 text-green-800 px-2 py-1 rounded text-xs font-semibold w-full block">Paid</span>
                          ) : sale.payment_status === 'partial' ? (
                            <span className="bg-yellow-100 text-yellow-800 px-2 py-1 rounded text-xs font-semibold w-full block">Partial</span>
                          ) : (
                            <span className="bg-red-100 text-red-800 px-2 py-1 rounded text-xs font-semibold w-full block">Pending</span>
                          )}
                          {sale.is_on_approval && (
                            <span className="bg-purple-100 text-purple-800 px-2 py-1 rounded text-[10px] font-bold w-full block uppercase">
                              On Approval {sale.approval_amount > 0 ? `(₹${sale.approval_amount.toLocaleString('en-IN')})` : ''}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => downloadInvoice(sale.id)}
                          className="text-blue-600 hover:text-blue-800 p-1 rounded hover:bg-blue-50"
                          title="View/Print Invoice"
                        >
                          <Download size={18} />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {salesData?.hasMore && (
                <div className="p-4 flex justify-center bg-white border-t">
                  <Button 
                    type="button"
                    variant="outline" 
                    onClick={() => setSalesPage(p => p + 1)}
                    className="flex items-center gap-2 hover:bg-blue-50 border-blue-200 text-blue-700"
                  >
                    <ArrowDown className="w-4 h-4" />
                    Load More Records
                  </Button>
                </div>
              )}
            </div>

          </div>
        </div>
      )}

      {!loading && activeTab === 'purchase-summary' && purchaseSummary && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-2xl font-bold text-gray-800">Purchase Summary</h3>
            <Button
              type="button"
              disabled={isExporting}
              onClick={async () => {
                if (isExporting) return;
                setIsExporting(true);
                setExportStatus('Fetching data...');
                try {
                  const res = await reportsApi.purchases({ 
                    startDate, 
                    endDate, 
                    limit: 10000,
                    vendor_id: isVendor ? user?.vendor_id : selectedVendor || undefined 
                  });
                  
                  const allPurchases = res?.data?.data?.detailedList || res?.data?.detailedList || [];
                  const headers = [
                    'PO Number', 'Order Date', 'Vendor', 'Vendor Invoice No', 'Total Items', 
                    'Base Amount', 'GST', 'Total Amount'
                  ];
                  const rows = allPurchases.map((po: any) => [
                    po.po_number || po.order_number || 'N/A',
                    new Date(po.order_date).toLocaleDateString(),
                    po.vendor?.name || 'N/A',
                    po.invoice_number || 'N/A',
                    po.total_items || 0,
                    po.taxable_value || 0,
                    Math.round(Number((po.total_amount || 0) - (po.taxable_value || 0) - (po.ledger_freight || 0))),
                    Math.round(Number(po.total_amount || 0))
                  ]);
                  exportToCSV(`purchase-summary-${startDate}-to-${endDate}.csv`, headers, rows);
                } catch (error) {
                  console.error('Export failed:', error);
                } finally {
                  setIsExporting(false);
                  setExportStatus('');
                }
              }}
              className="px-4 py-2 flex items-center bg-green-600 hover:bg-green-700 text-white shadow-md rounded-lg transition-all"
            >
              <Download className="w-4 h-4 mr-2" />
              {isExporting ? 'Preparing CSV...' : 'CSV Download'}
            </Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <div className="bg-gradient-to-r from-emerald-500 to-teal-600 p-6 rounded-lg text-white">
              <p className="text-sm opacity-90">Total Purchase</p>
              <p className="text-3xl font-bold">₹{(Number(purchaseSummary?.totalPurchase) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
            </div>
            <div className="bg-gradient-to-r from-blue-500 to-indigo-600 p-6 rounded-lg text-white">
              <p className="text-sm opacity-90">PO Count</p>
              <p className="text-3xl font-bold">{Number(purchaseSummary?.poCount) || 0}</p>
            </div>
            <div className="bg-gradient-to-r from-orange-500 to-amber-600 p-6 rounded-lg text-white">
              <p className="text-sm opacity-90">Total Items</p>
              <p className="text-3xl font-bold">{Number(purchaseSummary?.totalItems) || 0}</p>
            </div>
            <div className="bg-gradient-to-r from-red-500 to-pink-600 p-6 rounded-lg text-white">
              <p className="text-sm opacity-90">Avg PO Value</p>
              <p className="text-3xl font-bold">₹{(Number(purchaseSummary?.avgPOValue) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
            </div>
          </div>

          <div className="mt-8">
            <h4 className="text-xl font-bold text-gray-800 mb-4">Detailed Purchase Records</h4>
            <div className="overflow-auto max-h-[600px] border border-gray-100 rounded-xl shadow-sm">
              <table className="w-full border-collapse">
                <thead className="sticky top-0 z-10 bg-gray-100/95 backdrop-blur-sm shadow-sm">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">
                      <span>PO Number</span>
                      <TableSearchInput placeholder="PO #" value={columnFilters['po'] || ''} onChange={(val) => handleColumnFilterChange('po', val)} />
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Order Date</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">
                      <span>Vendor</span>
                      <TableSearchInput placeholder="Vendor" value={columnFilters['pvnd'] || ''} onChange={(val) => handleColumnFilterChange('pvnd', val)} />
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Vendor Invoice No</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Total Items</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Base Amount</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">GST</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Total Amount</th>
                    <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Attachment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {filteredPurchaseDetails.map((po: any) => (
                    <tr key={po.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 font-semibold text-sm">{po.po_number || po.order_number || 'N/A'}</td>
                      <td className="px-4 py-3 text-sm">{new Date(po.order_date).toLocaleDateString()}</td>
                      <td className="px-4 py-3 text-sm">{po.vendor?.name || 'N/A'}</td>
                      <td className="px-4 py-3 text-sm ">{po.invoice_number || 'N/A'}</td>
                      <td className="px-4 py-3 text-center">{po.total_items || 0}</td>
                      <td className="px-4 py-3 text-right">
                        ₹{(po.taxable_value || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right">
                        ₹{Math.round(Number((po.total_amount || 0) - (po.taxable_value || 0) - (po.ledger_freight || 0))).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-green-600">
                        ₹{Math.round(Number(po.total_amount || 0)).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {po.vendor_invoice_attachment ? (
                          <a
                            href={po.vendor_invoice_attachment}
                            download={`invoice-${po.po_number || po.order_number || po.id}`}
                            className="inline-flex items-center px-3 py-1 bg-blue-600 text-white rounded hover:bg-blue-700 text-xs"
                          >
                            <Download className="w-4 h-4 mr-1" />
                            Download
                          </a>
                        ) : (
                          <span className="text-gray-400 text-xs">No file</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {purchaseData?.hasMore && (
                <div className="p-4 flex justify-center bg-white border-t">
                  <Button 
                    type="button"
                    variant="outline" 
                    onClick={() => setPurchasePage(p => p + 1)}
                    className="flex items-center gap-2 hover:bg-blue-50 border-blue-200 text-blue-700"
                  >
                    <ArrowDown className="w-4 h-4" />
                    Load More Records
                  </Button>
                </div>
              )}
            </div>

          </div>
        </div>
      )}

      {!loading && activeTab === 'inventory-analysis' && (
        <div className="bg-white rounded-lg shadow-md p-6">
           <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
            <h3 className="text-2xl font-bold text-gray-800">Inventory Analysis</h3>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center bg-amber-50 border border-amber-200 rounded-xl p-1 shadow-sm">
                <div className="flex items-center px-3 py-1.5 bg-amber-100/50 rounded-lg mr-1 border border-amber-200/50">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700 mr-2" />
                  <span className="text-[10px] font-black text-amber-800 uppercase tracking-tighter">Audit Missing Data:</span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const newValue = columnFilters['isz'] === 'Unknown' ? '' : 'Unknown';
                    setColumnFilters(prev => ({ 
                      ...prev, 
                      isz: newValue,
                      // Clear conflicting text filters when auditing
                      brc: '', dsg: '', ivn: ''
                    }));
                  }}
                  className={`h-8 px-4 text-[10px] font-black transition-all rounded-lg ${columnFilters['isz'] === 'Unknown' ? 'bg-amber-600 text-white shadow-md' : 'text-amber-700 hover:bg-amber-200'}`}
                >
                  SIZES
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const newValue = columnFilters['icl'] === 'Unknown' ? '' : 'Unknown';
                    setColumnFilters(prev => ({ 
                      ...prev, 
                      icl: newValue,
                      brc: '', dsg: '', ivn: ''
                    }));
                  }}
                  className={`h-8 px-4 text-[10px] font-black border-l border-amber-200 transition-all rounded-lg ${columnFilters['icl'] === 'Unknown' ? 'bg-amber-600 text-white shadow-md' : 'text-amber-700 hover:bg-amber-200'}`}
                >
                  COLORS
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const newValue = columnFilters['grp'] === 'Unknown' ? '' : 'Unknown';
                    setColumnFilters(prev => ({ 
                      ...prev, 
                      grp: newValue,
                      brc: '', dsg: '', ivn: ''
                    }));
                  }}
                  className={`h-8 px-4 text-[10px] font-black border-l border-amber-200 transition-all rounded-lg ${columnFilters['grp'] === 'Unknown' ? 'bg-amber-600 text-white shadow-md' : 'text-amber-700 hover:bg-amber-200'}`}
                >
                  CATEGORIES
                </Button>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setColumnFilters({})}
                className="h-10 px-4 text-[10px] font-black text-red-600 border-red-200 hover:bg-red-50 hover:border-red-300 rounded-xl flex items-center gap-2 shadow-sm"
              >
                <X className="w-3.5 h-3.5" />
                CLEAR FILTERS
              </Button>

              <div className="flex gap-2 ml-auto">
                <Button
                  type="button"
                  variant="outline"
                  onClick={async () => {
                    try {
                      setExportStatus('Fetching all records for CSV...');
                      setIsExporting(true);
                      setExportTotal(0);
                      setExportProgress(0);
                      
                      const CHUNK = 2000;
                      const firstRes = await reportsApi.inventory({ 
                        ...reportFilters, 
                        barcode: columnFilters.brc,
                        design: columnFilters.dsg,
                        productGroup: columnFilters.grp,
                        size: columnFilters.isz,
                        color: columnFilters.icl,
                        limit: CHUNK, 
                        page: 1,
                        exportMode: true
                      });
                      
                      const total = firstRes.data.total || 0;
                      setExportTotal(total);
                      
                      const allData = [];
                      allData.push(...(firstRes.data.data || []));
                      
                      let recordsLoaded = allData.length;
                      setExportProgress(recordsLoaded);
                      
                      const totalPages = Math.ceil(total / CHUNK);
                      for (let p = 2; p <= totalPages; p++) {
                        setExportStatus(`Fetching records ${recordsLoaded} of ${total}...`);
                        const res = await reportsApi.inventory({ 
                          ...reportFilters, 
                          barcode: columnFilters.brc,
                          design: columnFilters.dsg,
                          productGroup: columnFilters.grp,
                          size: columnFilters.isz,
                          color: columnFilters.icl,
                          limit: CHUNK, 
                          page: p,
                          exportMode: true,
                          skipSummary: true
                        });
                        allData.push(...(res.data?.data || []));
                        recordsLoaded = allData.length;
                        setExportProgress(recordsLoaded);
                      }

                      setExportStatus('Generating CSV...');
                      const headers = ['Category', 'Design', 'Color', 'Size', 'HSN', 'Physical Barcode', 'Structured Barcode', 'Cost', 'MRP', 'Total Qty', 'Available Qty', 'Returned to Vendor', 'Sold Qty', 'Invoice No', 'Invoice Date', 'Vendor'];
                      const csvContent = [
                        headers.join(','),
                        ...allData.map(item => [
                          `"${item.productGroup || ''}"`,
                          `"${item.design || ''}"`,
                          `"${item.color || ''}"`,
                          `"${item.size || ''}"`,
                          `"${item.hsn || ''}"`,
                          `"${item.barcode_alias || ''}"`,
                          `"${item.barcode || ''}"`,
                          item.cost,
                          item.mrp,
                          item.totalQty || 0,
                          item.availableQty || 0,
                          item.returnedQty || 0,
                          item.soldQty || 0,
                          `"${item.poInvoiceNumber || ''}"`,
                          `"${item.poDate ? new Date(item.poDate).toLocaleDateString() : ''}"`,
                          `"${item.vendorName || ''}"`
                        ].join(','))
                      ].join('\n');

                      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                      const link = document.createElement('a');
                      link.href = URL.createObjectURL(blob);
                      link.setAttribute('download', `Inventory-Analysis-Report-${startDate}-to-${endDate}.csv`);
                      document.body.appendChild(link);
                      link.click();
                      document.body.removeChild(link);
                      setIsExporting(false);
                    } catch (error) {
                      console.error('CSV Export failed:', error);
                      setIsExporting(false);
                    }
                  }}
                  className="px-4 py-2 flex items-center text-amber-700 border-amber-300 hover:bg-amber-50"
                >
                  <FileText className="w-4 h-4 mr-2" />
                  Fast CSV Export
                </Button>

                <Button
                  type="button"
                  onClick={async () => {
                    if (isExporting) return;
                    setIsExporting(true);
                    setExportProgress(0);
                    setExportTotal(0);
                    setExportStatus('Starting export...');
                    
                    try {
                      setExportStatus('Checking total records...');
                      const CHUNK_SIZE_TEXT = 2000;
                      
                      const firstRes = await reportsApi.inventory({ 
                        ...reportFilters, 
                        barcode: columnFilters.brc,
                        design: columnFilters.dsg,
                        productGroup: columnFilters.grp,
                        size: columnFilters.isz,
                        color: columnFilters.icl,
                        limit: CHUNK_SIZE_TEXT, 
                        page: 1,
                        exportMode: true,
                        includePhotos: false  // Fetch data first without photos to avoid "Invalid string length" error
                      });
                      
                      const total = firstRes.data.total || 0;
                      setExportTotal(total);
                      
                      const allData = Array(total);
                      const firstBatchData = firstRes.data.data || [];
                      for (let i = 0; i < firstBatchData.length; i++) {
                        allData[i] = firstBatchData[i];
                      }
                      
                      let recordsLoaded = firstBatchData.length;
                      setExportProgress(recordsLoaded);
                      
                      const totalPagesText = Math.ceil(total / CHUNK_SIZE_TEXT);
                      for (let p = 2; p <= totalPagesText; p++) {
                        setExportStatus(`Fetching records ${recordsLoaded} of ${total}...`);
                        const batchRes = await reportsApi.inventory({ 
                          ...reportFilters, 
                          barcode: columnFilters.brc,
                          design: columnFilters.dsg,
                          productGroup: columnFilters.grp,
                          size: columnFilters.isz,
                          color: columnFilters.icl,
                          limit: CHUNK_SIZE_TEXT, 
                          page: p,
                          exportMode: true,
                          includePhotos: false,  // No photos in bulk fetch
                          skipSummary: true
                        });
                        const batchData = batchRes.data?.data || [];
                        const startIndex = (p - 1) * CHUNK_SIZE_TEXT;
                        for (let i = 0; i < batchData.length; i++) {
                          allData[startIndex + i] = batchData[i];
                        }
                        recordsLoaded += batchData.length;
                        setExportProgress(recordsLoaded);
                      }

                      const finalData = allData.filter(d => d !== undefined);
                      
                      setExportStatus('Generating Excel file with photos (this may take a moment)...');
                      const headers = [
                        'Photo', 'Category', 'Design', 'Color', 'Size', 'HSN', 'Physical Barcode', 'Structured Barcode', 'Purchase Price', 'MRP', 'Total Qty', 'Available Qty', 'Returned to Vendor', 'Sold Qty', 'Invoice No', 'Invoice Date', 
                        'Vendor', 'GST', 'Landed Cost', 'Stock Value', 'Potential Profit', 'Sold Profit'
                      ];

                      // Build rows without photos first (photos fetched row-by-row below)
                      const rows: any[][] = finalData.map((item: any) => [
                        item.barcode,   // placeholder — photo fetched per-row below
                        item.productGroup,
                        item.design,
                        item.color || '-',
                        item.size || '-',
                        item.hsn || '-',
                        item.barcode_alias || '-',
                        item.barcode,
                        item.cost,
                        item.mrp,
                        item.totalQty || 0,
                        item.availableQty || 0,
                        item.returnedQty || 0,
                        item.soldQty || 0,
                        item.poInvoiceNumber || '-',
                        item.poDate ? new Date(item.poDate).toLocaleDateString() : '-',
                        item.vendorName || '-',
                        item.purchaseGstAmount || 0,
                        item.landedCost || item.cost,
                        item.inventoryValue,
                        item.potentialProfit,
                        item.soldProfit
                      ]);

                      // Fetch photos with concurrency limit (5 at a time) and de-duplication cache
                      setExportStatus('Fetching product photos...');
                      const photoCache: Record<string, string> = {};
                      const PHOTO_BATCH = 5; // fetch 5 photos at a time
                      const uniqueBarcodes = [...new Set(finalData.map((d: any) => d.barcode).filter((b: string) => b && b !== 'NO BARCODE' && b !== '-'))];
                      
                      for (let b = 0; b < uniqueBarcodes.length; b += PHOTO_BATCH) {
                        const batch = uniqueBarcodes.slice(b, b + PHOTO_BATCH);
                        setExportStatus(`Fetching photos ${Math.min(b + PHOTO_BATCH, uniqueBarcodes.length)} of ${uniqueBarcodes.length}...`);
                        await Promise.all(batch.map(async (barcodeKey: string) => {
                          try {
                            const photoRes = await reportsApi.getInventoryPhoto(barcodeKey);
                            if (photoRes.success && photoRes.data) {
                              photoCache[barcodeKey] = photoRes.data;
                            }
                          } catch {
                            // No photo for this barcode
                          }
                        }));
                      }

                      // Apply fetched photos into rows
                      for (let i = 0; i < finalData.length; i++) {
                        rows[i][0] = photoCache[finalData[i].barcode] || '-';
                      }

                      await exportToExcelWithImages(`inventory-analysis-${new Date().toISOString().split('T')[0]}.xlsx`, headers, rows, 0);
                      setExportStatus('Download complete!');
                    } catch (err) {
                      console.error('Export failed:', err);
                      setExportStatus('Export failed. Please try again.');
                    } finally {
                      setTimeout(() => setIsExporting(false), 2000);
                    }
                  }}
                  disabled={isExporting}
                  className="px-4 py-2 flex items-center bg-green-600 hover:bg-green-700 text-white shadow-md transition-all rounded-lg relative overflow-hidden"
                >
                  <Download className={`w-4 h-4 mr-2 ${isExporting ? 'animate-bounce' : ''}`} />
                  {isExporting ? (
                    <span className="relative z-10">
                      {exportTotal > 0 ? `${Math.round((exportProgress/exportTotal)*100)}%` : 'Preparing...'}
                    </span>
                  ) : 'Excel Download'}
                  {isExporting && exportTotal > 0 && (
                    <div 
                      className="absolute bottom-0 left-0 h-1 bg-green-400 transition-all duration-300"
                      style={{ width: `${(exportProgress/exportTotal)*100}%` }}
                    />
                  )}
                </Button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-8">
            <div className="bg-gradient-to-br from-blue-600 to-indigo-700 p-5 rounded-2xl text-white shadow-lg shadow-blue-100">
              <p className="text-[10px] font-black uppercase opacity-80 tracking-widest mb-1">Total Available Items</p>
              <p className="text-2xl font-black">{(inventorySummary?.totalAvailable || 0).toLocaleString()}</p>
            </div>
            <div className="bg-gradient-to-br from-emerald-500 to-teal-600 p-5 rounded-2xl text-white shadow-lg shadow-emerald-100">
              <p className="text-[10px] font-black uppercase opacity-80 tracking-widest mb-1">Total Sold Items</p>
              <p className="text-2xl font-black">{(inventorySummary?.totalSold || 0).toLocaleString()}</p>
            </div>
            <div className="bg-gradient-to-br from-orange-400 to-amber-600 p-5 rounded-2xl text-white shadow-lg shadow-orange-100">
              <p className="text-[10px] font-black uppercase opacity-80 tracking-widest mb-1">Total Returned Items</p>
              <p className="text-2xl font-black">{(inventorySummary?.totalReturnedItemsCount || 0).toLocaleString()}</p>
            </div>
            <div className="bg-gradient-to-br from-orange-500 to-amber-600 p-5 rounded-2xl text-white shadow-lg shadow-orange-100">
              <p className="text-[10px] font-black uppercase opacity-80 tracking-widest mb-1">Inventory Cost Value</p>
              <p className="text-2xl font-black">₹{(inventorySummary?.totalCostValue || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</p>
            </div>
            <div className="bg-gradient-to-br from-purple-500 to-pink-600 p-5 rounded-2xl text-white shadow-lg shadow-purple-100">
              <p className="text-[10px] font-black uppercase opacity-80 tracking-widest mb-1">Total Sold Profit (Est.)</p>
              <p className="text-2xl font-black">₹{(inventorySummary?.estProfit || 0).toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</p>
            </div>
          </div>

          <div className="mt-8 overflow-auto max-h-[600px] border border-gray-100 rounded-xl shadow-sm">
            <table className="w-full border-collapse">
              <thead className="sticky top-0 z-10 bg-gray-100/95 backdrop-blur-sm shadow-sm">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Photo</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase min-w-[120px]">
                    <span>Category</span>
                    <TableSearchInput placeholder="Category" value={columnFilters['grp'] || ''} onChange={(val) => handleColumnFilterChange('grp', val)} />
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase min-w-[120px]">
                    <span>Design</span>
                    <TableSearchInput placeholder="Design" value={columnFilters['dsg'] || ''} onChange={(val) => handleColumnFilterChange('dsg', val)} />
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase min-w-[120px]">
                    <span>Color</span>
                    <TableSearchInput placeholder="Color" value={columnFilters['icl'] || ''} onChange={(val) => handleColumnFilterChange('icl', val)} />
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase min-w-[100px]">
                    <span>Size</span>
                    <TableSearchInput placeholder="Size" value={columnFilters['isz'] || ''} onChange={(val) => handleColumnFilterChange('isz', val)} />
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">HSN</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase min-w-[100px]">
                    <span>Item Code</span>
                    <TableSearchInput placeholder="Code" value={columnFilters['brc'] || ''} onChange={(val) => handleColumnFilterChange('brc', val)} />
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Purchase Price</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">MRP</th>
                  <th className="px-4 py-3 text-center text-xs font-bold text-gray-500 uppercase">Total</th>
                  <th 
                    onClick={() => handleSort('availableQty')}
                    className="px-4 py-3 text-center text-xs font-bold text-blue-600 uppercase cursor-pointer hover:bg-gray-200/50 transition-colors group"
                  >
                    <div className="flex items-center justify-center">
                      <span>Available</span>
                      <SortIcon field="availableQty" sortField={sortField} sortDirection={sortDirection} />
                    </div>
                  </th>
                  <th className="px-4 py-3 text-center text-xs font-bold text-red-500 uppercase">Return</th>
                  <th 
                    onClick={() => handleSort('soldQty')}
                    className="px-4 py-3 text-center text-xs font-bold text-emerald-600 uppercase cursor-pointer hover:bg-gray-200/50 transition-colors group"
                  >
                    <div className="flex items-center justify-center">
                      <span>Sold</span>
                      <SortIcon field="soldQty" sortField={sortField} sortDirection={sortDirection} />
                    </div>
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase whitespace-nowrap">Invoice No</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase whitespace-nowrap">Date</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase min-w-[140px]">
                    <span>Vendor</span>
                    <TableSearchInput placeholder="Vendor" value={columnFilters['ivn'] || ''} onChange={(val) => handleColumnFilterChange('ivn', val)} />
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase text-blue-600">GST</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase text-indigo-600">Landed</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Stock Val</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Profit(P)</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Profit(S)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredInventoryData.map((item: any, idx: number) => (
                  <tr key={idx} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {inventoryPhotos[item.barcode] ? (
                        <div className="flex flex-col items-center gap-2">
                          <img 
                            src={inventoryPhotos[item.barcode]} 
                            alt="Product" 
                            className="h-16 w-16 object-cover rounded shadow-sm cursor-pointer"
                            onClick={() => window.open(inventoryPhotos[item.barcode], '_blank')}
                          />
                          <button 
                            onClick={() => setInventoryPhotos(prev => {
                              const next = { ...prev };
                              delete next[item.barcode];
                              return next;
                            })}
                            className="text-[10px] text-red-600 hover:underline"
                          >
                            Hide
                          </button>
                        </div>
                      ) : (
                        <button 
                          onClick={() => fetchPhoto(item.barcode)}
                          className="px-2 py-1 bg-blue-50 text-blue-600 rounded border border-blue-200 hover:bg-blue-100 text-xs transition-colors"
                        >
                          View Photo
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm font-medium">{item.productGroup}</td>
                    <td className="px-4 py-3">
                      <button 
                        onClick={() => setDrillingDesign({ design_no: item.design })}
                        className="text-left group/design"
                      >
                        <div className="font-extrabold text-blue-600 text-sm group-hover/design:text-blue-800 transition-colors border-b border-blue-200 border-dashed hover:border-blue-400">
                          {item.design}
                        </div>
                      </button>
                    </td>
                    <td className="px-4 py-3 text-xs">{item.color || '-'}</td>
                    <td className="px-4 py-3 text-xs">{item.size || '-'}</td>
                    <td className="px-4 py-3 text-xs">{item.hsn || '-'}</td>
                    <td className="px-4 py-3 font-mono text-xs">{item.barcode}</td>
                    <td className="px-4 py-3 text-right font-semibold">₹{(item.cost || 0).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-right font-semibold">₹{(item.mrp || 0).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-center text-gray-400 font-medium">{item.totalQty || 0}</td>
                    <td className="px-4 py-3 text-center font-bold text-blue-600 bg-blue-50/50">{item.availableQty}</td>
                    <td className="px-4 py-3 text-center font-bold text-red-500">{item.returnedQty || 0}</td>
                    <td className="px-4 py-3 text-center font-black text-emerald-600 bg-emerald-50/50">{item.soldQty}</td>
                    <td className="px-4 py-3 text-xs font-bold text-gray-600">{item.poInvoiceNumber || '-'}</td>
                    <td className="px-4 py-3 text-xs text-gray-500">{item.poDate ? new Date(item.poDate).toLocaleDateString() : '-'}</td>
                    <td className="px-4 py-3 text-xs font-bold text-gray-600">{item.vendorName || '-'}</td>
                    <td className="px-4 py-3 text-right text-blue-600">₹{(item.purchaseGstAmount || 0).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-right font-semibold text-indigo-600">₹{(item.landedCost || item.cost || 0).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-right font-black text-emerald-600">₹{(item.inventoryValue || 0).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-right font-bold text-emerald-600">₹{(item.potentialProfit || 0).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-right font-bold text-purple-600">₹{(item.soldProfit || 0).toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {inventoryData?.hasMore && (
            <div className="mt-4 flex justify-center">
              <Button
                variant="outline"
                onClick={() => setInventoryPage(prev => prev + 1)}
                disabled={isLoadingInventory}
                className="w-full max-w-md py-6 border-2 border-dashed border-gray-300 hover:border-blue-500 hover:bg-blue-50 transition-all text-gray-600 font-bold uppercase tracking-widest text-xs"
              >
                {isLoadingInventory ? 'Loading Items...' : 'Load More Inventory Items'}
              </Button>
            </div>
          )}

        </div>
      )}

      {!loading && activeTab === 'profitability' && profitabilityData && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <div className="flex items-center space-x-4">
              <h3 className="text-2xl font-bold text-gray-800">Profitability Analysis</h3>
              <div className="flex bg-gray-100 p-1 rounded-xl shadow-inner border border-gray-200">
                <button
                  onClick={() => setProfitabilityView('sales')}
                  className={`px-6 py-2 rounded-lg text-xs font-black transition-all ${
                    profitabilityView === 'sales' 
                    ? 'bg-blue-600 text-white shadow-md scale-105' 
                    : 'text-gray-500 hover:text-gray-700 hover:bg-gray-200/50'
                  }`}
                >
                  SALES BASED
                </button>
                <button
                  onClick={() => setProfitabilityView('purchase')}
                  className={`px-6 py-2 rounded-lg text-xs font-black transition-all ${
                    profitabilityView === 'purchase' 
                    ? 'bg-indigo-600 text-white shadow-md scale-105' 
                    : 'text-gray-500 hover:text-gray-700 hover:bg-gray-200/50'
                  }`}
                >
                  PURCHASE BASED
                </button>
                <button
                  onClick={() => setProfitabilityView('vendor')}
                  className={`px-6 py-2 rounded-lg text-xs font-black transition-all ${
                    profitabilityView === 'vendor' 
                    ? 'bg-purple-600 text-white shadow-md scale-105' 
                    : 'text-gray-500 hover:text-gray-700 hover:bg-gray-200/50'
                  }`}
                >
                  VENDOR SUMMARY
                </button>
              </div>
              <div className="flex bg-amber-50 p-1 rounded-xl shadow-inner border border-amber-200 ml-4">
                <button
                  onClick={() => setGstViewMode('net')}
                  className={`px-4 py-2 rounded-lg text-[10px] font-black transition-all ${
                    gstViewMode === 'net' 
                    ? 'bg-amber-600 text-white shadow-md' 
                    : 'text-amber-700 hover:bg-amber-100'
                  }`}
                >
                  EXCL. GST
                </button>
                <button
                  onClick={() => setGstViewMode('gross')}
                  className={`px-4 py-2 rounded-lg text-[10px] font-black transition-all ${
                    gstViewMode === 'gross' 
                    ? 'bg-amber-600 text-white shadow-md' 
                    : 'text-amber-700 hover:bg-amber-100'
                  }`}
                >
                  INCL. GST
                </button>
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={loading}
                onClick={() => {
                  const isGross = gstViewMode === 'gross';
                  const headers = [
                    'Arrival Date', 'Vendor', 'Barcode', 'Design', 
                    'Qty', 'Returns', 
                    `Unit Cost (${isGross ? 'Incl. GST' : 'Excl. GST'})`, 
                    `Total Cost (${isGross ? 'Incl. GST' : 'Excl. GST'})`, 
                    'MRP', 'Discount', 
                    'Margin %', 
                    `Line Revenue (${isGross ? 'Incl. GST' : 'Excl. GST'})`, 
                    'Total Profit', 
                    'Margin %'
                  ];
                  
                  const rows = (profitabilityData?.details || []).map((item: any) => {
                    const unitCost = Number(item.cost) || 0;
                    const itemCost = (Number(item.totalCost) || 0) + (isGross ? (Number(item.cost_gst) || 0) : 0);
                    const itemRev = (Number(item.revenue) || 0) + (isGross ? (Number(item.gst) || 0) : 0);
                    const itemProfit = itemRev - itemCost;
                    const itemMargin = itemRev > 0 ? (itemProfit / itemRev) * 100 : 0;

                    return [
                      new Date(item.date).toLocaleDateString(),
                      item.vendor_name || 'N/A',
                      item.barcode,
                      item.design_no,
                      item.quantity,
                      item.return_qty || 0,
                      (unitCost + (isGross ? (unitCost * (Number(item.gst_percentage || 12) / 100)) : 0)).toFixed(2),
                      itemCost.toFixed(2),
                      (Number(item.mrp) || 0).toFixed(2),
                      (Number(item.discount) || 0).toFixed(2),
                      (item.margin || itemMargin).toFixed(2) + '%',
                      itemRev.toFixed(2),
                      itemProfit.toFixed(2),
                      (item.margin || itemMargin).toFixed(2) + '%'
                    ];
                  });

                  // Export as simple CSV
                  const csvContent = [
                    headers.join(','),
                    ...rows.map((row: any) => row.map((cell: any) => `"${cell}"`).join(','))
                  ].join('\n');

                  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                  const link = document.createElement('a');
                  link.href = URL.createObjectURL(blob);
                  link.setAttribute('download', `Fast-Export-${startDate}-to-${endDate}.csv`);
                  document.body.appendChild(link);
                  link.click();
                  document.body.removeChild(link);
                }}
                className="px-4 py-2 flex items-center text-amber-700 border-amber-300 hover:bg-amber-50"
              >
                <FileText className="w-4 h-4 mr-2" />
                Fast CSV Export
              </Button>

              <Button
                type="button"
                disabled={isExporting}
                onClick={async () => {
                  if (isExporting) return;
                  setIsExporting(true);
                  try {
                    const isGross = gstViewMode === 'gross';
                    let dataToExport = null;

                    if (profitabilityView === 'sales') {
                      const res = await reportsApi.profitability({ ...reportFilters, exportMode: true });
                      dataToExport = res.data;
                    } else if (profitabilityView === 'purchase') {
                      const res = await reportsApi.purchaseAnalysis({ ...reportFilters, exportMode: true });
                      dataToExport = res.data?.data || res.data;
                    }

                    if (profitabilityView === 'vendor') {
                      const headers = [
                        'Vendor Name', 'Purchased Qty', `Purchase Cost (${isGross ? 'Incl. GST' : 'Excl. GST'})`, 
                        'Available Stock (Current)', 'Sold Qty (Net)', `Sold Cost (${isGross ? 'Incl. GST' : 'Excl. GST'})`, 
                        `Total Revenue (${isGross ? 'Incl. GST' : 'Excl. GST'})`, 'GST Amount', 'Profit', 'Margin %'
                      ];
                      
                      const activeVendors = vendorProfitabilityData.filter((v: any) => 
                        (v.purchase_qty || 0) !== 0 || (v.total_revenue || 0) !== 0 || (v.current_stock || 0) !== 0 || (v.total_quantity || 0) !== 0
                      );

                      const rows = activeVendors.map((v: any) => {
                        const rowRev = (Number(v.total_revenue) || 0) + (isGross ? (Number(v.gst_amount) || 0) : 0);
                        const rowCost = (Number(v.total_cost) || 0) + (isGross ? (Number(v.cost_gst) || 0) : 0);
                        const rowProfit = rowRev - rowCost;
                        const rowMargin = rowRev > 0 ? (rowProfit / rowRev) * 100 : 0;

                        return [
                          v.vendor_name, v.purchase_qty || 0,
                          ((Number(v.purchase_cost) || 0) + (isGross ? (Number(v.purchase_cost) * 0.12) : 0)).toFixed(2),
                          v.current_stock || 0, v.total_quantity || 0,
                          rowCost.toFixed(2), rowRev.toFixed(2),
                          (Number(v.gst_amount) || 0).toFixed(2), rowProfit.toFixed(2), rowMargin.toFixed(2) + '%'
                        ];
                      });
                      exportToExcelWithImages(`${isGross ? 'Incl-GST' : 'Excl-GST'}-vendor-summary-${startDate}-to-${endDate}.xlsx`, headers, rows, -1);
                      return;
                    }

                    const headers = [
                      'Photo', profitabilityView === 'sales' ? 'Invoice' : 'Arrival Date', 
                      profitabilityView === 'sales' ? 'Date' : 'Vendor', profitabilityView === 'sales' ? 'Customer' : 'Barcode', 
                      'Vendor', 'Barcode', 'Design', 'Qty', 'Returns', 
                      `Unit Cost (${isGross ? 'Incl. GST' : 'Excl. GST'})`, `Total Cost (${isGross ? 'Incl. GST' : 'Excl. GST'})`, 
                      'MRP', 'Discount', profitabilityView === 'sales' ? `Unit Price (${isGross ? 'Incl. GST' : 'Excl. GST'})` : 'Margin %', 
                      `Line Revenue (${isGross ? 'Incl. GST' : 'Excl. GST'})`, 'Total Profit', 'Margin %'
                    ];
                    
                    const rows = (dataToExport?.details || []).map((item: any) => {
                      const unitCost = Number(item.cost) || 0;
                      const itemCost = (Number(item.totalCost) || 0) + (isGross ? (Number(item.cost_gst) || 0) : 0);
                      const itemRev = (Number(item.revenue) || 0) + (isGross ? (Number(item.gst) || 0) : 0);
                      const itemProfit = itemRev - itemCost;
                      const itemMargin = itemRev > 0 ? (itemProfit / itemRev) * 100 : 0;
                      const displayUnitPrice = Number(item.selling_price) || 0;

                      return [
                        item.photos?.[0] || '-',
                        profitabilityView === 'sales' ? item.invoice_number : new Date(item.date).toLocaleDateString(),
                        profitabilityView === 'sales' ? (item.invoice_date ? new Date(item.invoice_date).toLocaleDateString() : 'N/A') : (item.vendor_name || 'N/A'),
                        profitabilityView === 'sales' ? item.customer_name : item.barcode,
                        item.vendor_name || 'N/A', item.barcode, item.design_no, item.quantity, item.return_qty || 0,
                        (unitCost + (isGross ? (unitCost * (Number(item.gst_percentage || 12) / 100)) : 0)).toFixed(2),
                        itemCost.toFixed(2), (Number(item.mrp) || 0).toFixed(2), (Number(item.discount) || 0).toFixed(2),
                        profitabilityView === 'sales' 
                          ? (isGross ? displayUnitPrice : (displayUnitPrice / (1 + (Number(item.gst_percentage || 12) / 100)))).toFixed(2)
                          : (item.margin || itemMargin).toFixed(2) + '%',
                        itemRev.toFixed(2), itemProfit.toFixed(2), (item.margin || itemMargin).toFixed(2) + '%'
                      ];
                    });

                    exportToExcelWithImages(`${isGross ? 'Incl-GST' : 'Excl-GST'}-details-${startDate}-to-${endDate}.xlsx`, headers, rows, 0);
                  } catch (err) {
                    console.error('Export failed:', err);
                  } finally {
                    setIsExporting(false);
                  }
                }}
                className="px-4 py-2 flex items-center bg-green-600 hover:bg-green-700 text-white shadow-md transition-all rounded-lg"
              >
                <Download className={`w-4 h-4 mr-2 ${isExporting ? 'animate-bounce' : ''}`} />
                {isExporting ? 'Preparing...' : 'Excel Download'}
              </Button>
          </div>
        </div>
          {profitabilityView === 'sales' ? (
            <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-8">
              <div className="bg-gradient-to-br from-blue-600 to-indigo-700 p-5 rounded-2xl text-white shadow-lg shadow-blue-100">
                <p className="text-[10px] font-black uppercase opacity-70 tracking-widest mb-1">Revenue ({gstViewMode === 'net' ? 'Excl. GST' : 'Incl. GST'})</p>
                <p className="text-xl font-black">
                  ₹{filteredProfitabilitySummary.totalRev.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
              </div>
              <div className="bg-gradient-to-br from-rose-500 to-red-600 p-5 rounded-2xl text-white shadow-lg shadow-red-100">
                <p className="text-[10px] font-black uppercase opacity-70 tracking-widest mb-1">
                  Cost ({gstViewMode === 'net' ? 'Excl. GST' : 'Incl. GST'})
                </p>
                <p className="text-xl font-black">
                  ₹{filteredProfitabilitySummary.totalCost.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
              </div>
              <div className="bg-gradient-to-br from-emerald-500 to-teal-600 p-5 rounded-2xl text-white shadow-lg shadow-emerald-100">
                <p className="text-[10px] font-black uppercase opacity-70 tracking-widest mb-1">Gross Profit ({gstViewMode === 'net' ? 'Excl' : 'Incl'})</p>
                <p className="text-xl font-black">
                  ₹{filteredProfitabilitySummary.totalProfit.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
              </div>
              <div className="bg-white border-2 border-emerald-100 p-5 rounded-2xl shadow-sm transition-all hover:border-emerald-200">
                <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1">Profit Margin</p>
                <p className="text-2xl font-black text-emerald-600 leading-none">
                  {filteredProfitabilitySummary.totalRev > 0 ? ((filteredProfitabilitySummary.totalProfit / filteredProfitabilitySummary.totalRev) * 100).toFixed(2) : '0.00'}%
                </p>
              </div>
              <div className="bg-white border-2 border-gray-100 p-5 rounded-2xl shadow-sm transition-all hover:border-gray-200">
                <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1">Items Sold</p>
                <p className="text-2xl font-black text-gray-900 leading-none">{filteredProfitabilitySummary.totalQty.toLocaleString('en-IN')}</p>
              </div>
            </div>
          ) : profitabilityView === 'purchase' ? (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
              <div className="bg-gradient-to-br from-indigo-600 to-purple-700 p-5 rounded-2xl text-white shadow-lg shadow-indigo-100">
                <p className="text-[10px] font-black uppercase opacity-70 tracking-widest mb-1">Total Purchase (MRP)</p>
                <p className="text-xl font-black">₹{(Number(profitabilityData?.summary?.totalMRP) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
              </div>
              <div className="bg-gradient-to-br from-rose-500 to-red-600 p-5 rounded-2xl text-white shadow-lg shadow-red-100">
                <p className="text-[10px] font-black uppercase opacity-70 tracking-widest mb-1">Total Cost (Excl. GST)</p>
                <p className="text-xl font-black">₹{(Number(profitabilityData?.summary?.totalCost) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
              </div>
              <div className="bg-gradient-to-br from-emerald-500 to-teal-600 p-5 rounded-2xl text-white shadow-lg shadow-emerald-100">
                <p className="text-[10px] font-black uppercase opacity-70 tracking-widest mb-1">Purchase Discount (Earned)</p>
                <p className="text-xl font-black">₹{(Number(profitabilityData?.summary?.totalDiscount) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
              </div>
              <div className="bg-white border-2 border-indigo-100 p-5 rounded-2xl shadow-sm transition-all hover:border-indigo-200">
                <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1">Avg Purchase Margin</p>
                <p className="text-2xl font-black text-indigo-600 leading-none">{(Number(profitabilityData?.summary?.avgMargin) || 0).toFixed(2)}%</p>
              </div>
              <div className="bg-white border-2 border-gray-100 p-5 rounded-2xl shadow-sm transition-all hover:border-gray-200">
                <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1">Total Items Bought</p>
                <p className="text-2xl font-black text-gray-900 leading-none">{(Number(profitabilityData?.summary?.totalItems) || 0).toLocaleString('en-IN')}</p>
              </div>
            </div>
          ) : profitabilityView === 'vendor' ? (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
              <div className="bg-gradient-to-br from-blue-600 to-cyan-700 p-5 rounded-2xl text-white shadow-lg shadow-blue-100">
                <p className="text-[10px] font-black uppercase opacity-70 tracking-widest mb-1">Total Items Purchased</p>
                <p className="text-xl font-black">{(filteredVendorData.reduce((acc: any, curr: any) => acc + (curr.purchase_qty || 0), 0) || 0).toLocaleString()} <span className="text-xs opacity-60">Items</span></p>
                <p className="text-[10px] mt-1 font-bold opacity-80">Value: ₹{(filteredVendorData.reduce((acc: any, curr: any) => acc + (curr.purchase_cost || 0), 0) || 0).toLocaleString('en-IN')}</p>
              </div>
              <div className="bg-gradient-to-br from-purple-600 to-indigo-700 p-5 rounded-2xl text-white shadow-lg shadow-purple-100">
                <p className="text-[10px] font-black uppercase opacity-70 tracking-widest mb-1">Revenue ({gstViewMode === 'net' ? 'Excl. GST' : 'Incl. GST'})</p>
                <p className="text-xl font-black">
                  ₹{(() => {
                    const rev = filteredVendorData.reduce((acc: any, curr: any) => acc + (curr.total_revenue || 0), 0);
                    const gst = filteredVendorData.reduce((acc: any, curr: any) => acc + (curr.gst_amount || 0), 0);
                    return (gstViewMode === 'net' ? rev : (rev + gst)).toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
                  })()}
                </p>
                <div className="flex justify-between mt-1 items-center">
                  <p className="text-[10px] font-bold opacity-80">GST: ₹{(filteredVendorData.reduce((acc: any, curr: any) => acc + (curr.gst_amount || 0), 0) || 0).toLocaleString('en-IN')}</p>
                  <p className="text-[10px] font-bold opacity-80">Qty: {(filteredVendorData.reduce((acc: any, curr: any) => acc + (curr.total_quantity || 0), 0) || 0).toLocaleString()}</p>
                </div>
              </div>
              <div className="bg-gradient-to-br from-emerald-500 to-teal-600 p-5 rounded-2xl text-white shadow-lg shadow-emerald-100">
                <p className="text-[10px] font-black uppercase opacity-70 tracking-widest mb-1">Total Gross Profit ({gstViewMode === 'net' ? 'Excl' : 'Incl'})</p>
                <p className="text-xl font-black">
                  ₹{(() => {
                    const rev = filteredVendorData.reduce((acc: any, curr: any) => acc + (Number(curr.total_revenue) || 0) + (gstViewMode === 'gross' ? (Number(curr.gst_amount) || 0) : 0), 0);
                    const cost = filteredVendorData.reduce((acc: any, curr: any) => acc + (Number(curr.total_cost) || 0) + (gstViewMode === 'gross' ? (Number(curr.cost_gst) || 0) : 0), 0);
                    return (rev - cost).toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
                  })()}
                </p>
                <p className="text-[10px] mt-1 font-bold opacity-80">Avg Margin: {(() => {
                   const rev = filteredVendorData.reduce((acc: any, curr: any) => acc + (Number(curr.total_revenue) || 0) + (gstViewMode === 'gross' ? (Number(curr.gst_amount) || 0) : 0), 0);
                   const cost = filteredVendorData.reduce((acc: any, curr: any) => acc + (Number(curr.total_cost) || 0) + (gstViewMode === 'gross' ? (Number(curr.cost_gst) || 0) : 0), 0);
                   const profit = rev - cost;
                   return rev > 0 ? ((profit / rev) * 100).toFixed(2) : '0';
                })()}%</p>
              </div>
              <div className="bg-white border-2 border-purple-100 p-5 rounded-2xl shadow-sm transition-all hover:border-purple-200">
                <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1">Current Available Stock</p>
                <p className="text-2xl font-black text-purple-600 leading-none">
                  {(filteredVendorData.reduce((acc: any, curr: any) => acc + (curr.current_stock || 0), 0) || 0).toLocaleString()}
                </p>
                <p className="text-[10px] mt-2 text-gray-400 font-medium italic">Across all active batches</p>
              </div>
            </div>
          ) : null}

          {profitabilityView === 'vendor' && (
            <div className="bg-purple-50 border border-purple-100 p-4 rounded-xl mb-6 flex items-start space-x-3">
              <div className="bg-purple-600 p-2 rounded-lg mt-1">
                <Info className="w-5 h-5 text-white" />
              </div>
              <div className="flex-1">
                <h4 className="text-sm font-bold text-purple-900 mb-1 leading-tight uppercase tracking-widest font-black">Understanding the Vendor Summary</h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-purple-800/80">
                  <p><span className="font-bold text-purple-900 underline">Available Stock:</span> Total items currently in your shop (Total Inventory).</p>
                  <p><span className="font-bold text-purple-900 underline">Purchased (Period):</span> New stock received between <span className="font-black underline">{startDate}</span> and <span className="font-black underline">{endDate}</span>.</p>
                  <p><span className="font-bold text-purple-900 underline">Sold (Period):</span> Total items sold (minus returns) during these dates.</p>
                </div>
                <p className="text-[10px] text-purple-600 mt-2 font-medium italic">* If "Sold Qty" is more than "Purchased Qty", it means you are selling items from older stock.</p>
              </div>
            </div>
          )}

          <div className="mt-4 overflow-auto max-h-[600px] border border-gray-100 rounded-xl shadow-sm">
            <table className="w-full border-collapse">
              <thead className="sticky top-0 z-10 bg-gray-100/95 backdrop-blur-sm shadow-sm">
                <tr>
                  {profitabilityView === 'vendor' ? (
                    <>
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">
                        Vendor Name
                        <TableSearchInput placeholder="Search vendor..." value={columnFilters['vendor_name'] || ''} onChange={(val) => handleColumnFilterChange('vendor_name', val)} />
                      </th>
                      <th className="px-4 py-3 text-center text-xs font-bold text-blue-700 uppercase bg-blue-50/30">Purchased Qty</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-blue-700 uppercase bg-blue-50/30">Purchase Cost</th>
                      <th className="px-4 py-3 text-center text-xs font-bold text-purple-700 uppercase bg-purple-50/30">Available Stock</th>
                      <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Sold Qty</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-rose-700 uppercase italic">Sold Cost (COGS)</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-indigo-700 uppercase">Total Revenue {gstViewMode === 'gross' && '(Incl)'}</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-amber-700 uppercase">GST</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-emerald-700 uppercase italic">Profit {gstViewMode === 'gross' && '(Incl)'}</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Margin %</th>
                    </>
                  ) : (
                    <>
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">
                        <span>{profitabilityView === 'sales' ? 'Invoice' : 'Arrival Date'}</span>
                        {profitabilityView === 'sales' && (
                          <TableSearchInput placeholder="Inv #" value={columnFilters['pinv'] || ''} onChange={(val) => handleColumnFilterChange('pinv', val)} />
                        )}
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">
                        <span>{profitabilityView === 'sales' ? 'Date' : 'Vendor'}</span>
                        {profitabilityView !== 'sales' && (
                           <TableSearchInput placeholder="Vendor" value={columnFilters['pvnd'] || ''} onChange={(val) => handleColumnFilterChange('pvnd', val)} />
                        )}
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">
                        <span>{profitabilityView === 'sales' ? 'Customer' : 'Barcode'}</span>
                        {profitabilityView !== 'sales' && (
                           <TableSearchInput placeholder="Barcode" value={columnFilters['pbar'] || ''} onChange={(val) => handleColumnFilterChange('pbar', val)} />
                        )}
                      </th>
                      {profitabilityView === 'sales' && (
                        <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">
                          <span>Vendor</span>
                          <TableSearchInput placeholder="Vendor" value={columnFilters['pvnd'] || ''} onChange={(val) => handleColumnFilterChange('pvnd', val)} />
                        </th>
                      )}
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">
                        <span>{profitabilityView === 'sales' ? 'Barcode' : 'Design'}</span>
                        {profitabilityView === 'sales' ? (
                          <TableSearchInput placeholder="Barcode" value={columnFilters['pbar'] || ''} onChange={(val) => handleColumnFilterChange('pbar', val)} />
                        ) : (
                          <TableSearchInput placeholder="Design" value={columnFilters['pdsg'] || ''} onChange={(val) => handleColumnFilterChange('pdsg', val)} />
                        )}
                      </th>
                      {profitabilityView === 'sales' && (
                        <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">
                          <span>Design</span>
                          <TableSearchInput placeholder="Design" value={columnFilters['pdsg'] || ''} onChange={(val) => handleColumnFilterChange('pdsg', val)} />
                        </th>
                      )}
                      <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Qty</th>
                      {profitabilityView === 'sales' && (
                        <th className="px-4 py-3 text-center text-xs font-bold text-rose-500 uppercase">Returns</th>
                      )}
                      <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Unit Cost</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Total Cost</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">MRP</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase text-red-600">Disc.</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">
                        {profitabilityView === 'sales' ? 'Unit Price' : 'Margin %'}
                      </th>
                      {profitabilityView === 'sales' && (
                        <>
                          <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase border-l-2 border-blue-50/50">Total Rev.</th>
                          <th className="px-4 py-3 text-right text-xs font-bold text-amber-600 uppercase">GST</th>
                          <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase border-l border-gray-100 italic">Profit</th>
                          <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Margin %</th>
                        </>
                      )}
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {profitabilityView === 'vendor' ? (
                  filteredVendorData.map((v: any, idx: number) => (
                    <tr key={idx} className="hover:bg-purple-50/30 transition-colors group">
                      <td className="px-4 py-3 text-sm font-bold text-gray-900 border-r border-gray-100">{v.vendor_name}</td>
                      <td className="px-4 py-3 text-sm text-center font-black text-blue-600 bg-blue-50/10">{(v.purchase_qty || 0).toLocaleString()}</td>
                      <td className="px-4 py-3 text-sm text-right font-black text-blue-600 bg-blue-50/10">₹{(v.purchase_cost || 0).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-sm text-center font-black text-purple-600 bg-purple-50/10 border-r border-gray-100">{(v.current_stock || 0).toLocaleString()}</td>
                      <td className="px-4 py-3 text-sm text-center font-medium text-gray-600">{(v.total_quantity || 0).toLocaleString()}</td>
                      <td className="px-4 py-3 text-sm text-right font-black text-rose-600 italic">
                        ₹{(() => {
                          const cost = v.total_cost || 0;
                          const cGst = v.cost_gst || 0;
                          return (gstViewMode === 'net' ? cost : (cost + cGst)).toLocaleString('en-IN');
                        })()}
                      </td>
                      <td className="px-4 py-3 text-sm text-right font-black text-indigo-700">₹{(gstViewMode === 'net' ? (v.total_revenue || 0) : ((v.total_revenue || 0) + (v.gst_amount || 0))).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-sm text-right font-bold text-amber-600">₹{(v.gst_amount || 0).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-sm text-right font-black text-emerald-600 italic">
                        ₹{(() => {
                           const rev = (gstViewMode === 'net' ? (v.total_revenue || 0) : ((v.total_revenue || 0) + (v.gst_amount || 0)));
                           const cost = (gstViewMode === 'net' ? (v.total_cost || 0) : ((v.total_cost || 0) + (v.cost_gst || 0)));
                           return (rev - cost).toLocaleString('en-IN');
                        })()}
                      </td>
                      <td className={`px-4 py-3 text-sm text-right font-bold ${v.margin > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {(() => {
                          const rev = gstViewMode === 'net' ? (v.total_revenue || 0) : ((v.total_revenue || 0) + (v.gst_amount || 0));
                          const cost = gstViewMode === 'net' ? (v.total_cost || 0) : ((v.total_cost || 0) + (v.cost_gst || 0));
                          const profit = rev - cost;
                          return rev > 0 ? ((profit / rev) * 100).toFixed(2) : '0.00';
                        })()}%
                      </td>
                    </tr>
                  ))
                ) : (
                  filteredProfitabilityDetails.map((item: any, idx: number) => (
                    <tr key={idx} className="hover:bg-blue-50/20 transition-colors">
                      {profitabilityView === 'sales' ? (
                        <>
                          <td className="px-4 py-3 text-xs font-bold text-blue-600">{item.invoice_number}</td>
                          <td className="px-4 py-3 text-xs text-gray-500">
                            {item.invoice_date ? new Date(item.invoice_date).toLocaleDateString() : 'N/A'}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-gray-700">{item.customer_name}</td>
                          <td className="px-4 py-3 text-[10px] font-black text-indigo-500 italic uppercase">
                            {item.vendor_name || 'N/A'}
                          </td>
                          <td className="px-4 py-3 text-xs font-mono">{item.barcode}</td>
                          <td className="px-4 py-3 text-xs font-semibold">{item.design_no}</td>
                          <td className="px-4 py-3 text-xs text-center font-bold">{item.quantity}</td>
                          <td className="px-4 py-3 text-xs text-center font-bold text-rose-500">
                            {item.return_qty || 0}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-4 py-3 text-xs text-gray-500">
                            {item.date ? new Date(item.date).toLocaleDateString() : 'N/A'}
                          </td>
                          <td className="px-4 py-3 text-xs font-black text-indigo-500 italic uppercase">
                            {item.vendor_name || 'N/A'}
                          </td>
                          <td className="px-4 py-3 text-xs font-mono">{item.barcode}</td>
                          <td className="px-4 py-3 text-xs font-semibold">{item.design_no}</td>
                          <td className="px-4 py-3 text-xs text-center font-bold">{item.quantity}</td>
                        </>
                      )}
                      <td className="px-4 py-3 text-xs text-right">₹{(Number(item.cost) || 0).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-xs text-right">
                        ₹{(gstViewMode === 'net' ? (Number(item.totalCost) || 0) : (Number(item.totalCostGross) || 0)).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-xs text-right">₹{(Number(item.mrp) || 0).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-xs text-right text-red-600">₹{(Number(item.discount) || 0).toLocaleString('en-IN')}</td>
                      
                      {profitabilityView === 'sales' ? (
                        <>
                          <td className="px-4 py-3 text-xs text-right border-l-2 border-gray-100 font-medium opacity-70">₹{(Number(item.selling_price) || 0).toLocaleString('en-IN')}</td>
                          <td className="px-4 py-3 text-xs text-right font-black text-blue-600 bg-blue-50/30">
                            ₹{(gstViewMode === 'net' ? (Number(item.revenue) || 0) : ((Number(item.revenue) || 0) + (Number(item.gst) || 0))).toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-3 text-xs text-right font-bold text-amber-600">₹{(Number(item.gst) || 0).toLocaleString('en-IN')}</td>
                          <td className="px-4 py-3 text-xs text-right font-black text-emerald-700 border-l border-gray-100">
                            ₹{(() => {
                              const rev = (gstViewMode === 'net' ? (Number(item.revenue) || 0) : ((Number(item.revenue) || 0) + (Number(item.gst) || 0)));
                              const cost = (gstViewMode === 'net' ? (Number(item.totalCost) || 0) : (Number(item.totalCostGross) || 0));
                              return (rev - cost).toLocaleString('en-IN');
                            })()}
                          </td>
                          <td className={`px-4 py-3 text-xs text-right font-black ${((gstViewMode === 'net' ? (Number(item.revenue) || 0) : ((Number(item.revenue) || 0) + (Number(item.gst) || 0))) - (gstViewMode === 'net' ? (Number(item.totalCost) || 0) : (Number(item.totalCostGross) || 0))) >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                            {(() => {
                              const rev = (gstViewMode === 'net' ? (Number(item.revenue) || 0) : ((Number(item.revenue) || 0) + (Number(item.gst) || 0)));
                              const cost = (gstViewMode === 'net' ? (Number(item.totalCost) || 0) : (Number(item.totalCostGross) || 0));
                              const profit = rev - cost;
                              return rev > 0 ? ((profit / rev) * 100).toFixed(1) : '0.0';
                            })()}%
                          </td>
                        </>
                      ) : (
                        <td className="px-4 py-3 text-xs text-right font-black text-indigo-600 uppercase">
                          {(Number(item.margin) || 0).toFixed(1)}%
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!loading && activeTab === 'top-selling' && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-2xl font-bold text-gray-800">Top Selling Items</h3>
            <Button
              type="button"
              onClick={() => {
                const headers = ['Rank', 'Barcode', 'Design', 'Product Group', 'Quantity Sold', 'Revenue'];
                const rows = topSellingItems.map((item: any, idx: number) => [
                  idx + 1,
                  item.barcode,
                  item.design,
                  item.productGroup,
                  item.quantity,
                  item.revenue
                ]);
                exportToCSV(`top-selling-items-${startDate}-to-${endDate}.csv`, headers, rows);
              }}
              className="px-4 py-2 flex items-center"
            >
              <Download className="w-4 h-4 mr-2" />
              Export to CSV
            </Button>
          </div>
          <div className="overflow-auto max-h-[600px] border border-gray-100 rounded-xl shadow-sm">
            <table className="w-full border-collapse">
              <thead className="sticky top-0 z-10 bg-gray-100/95 backdrop-blur-sm shadow-sm">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Rank</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Barcode</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Design</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Product Group</th>
                  <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Quantity Sold</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {topSellingItems.map((item: any, idx: number) => (
                  <tr key={idx} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-bold text-gray-600">{idx + 1}</td>
                    <td className="px-4 py-3 font-mono text-sm">{item.barcode}</td>
                    <td className="px-4 py-3 font-semibold">{item.design}</td>
                    <td className="px-4 py-3">{item.productGroup}</td>
                    <td className="px-4 py-3 text-center font-bold text-green-600">{item.quantity}</td>
                    <td className="px-4 py-3 text-right font-semibold">₹{item.revenue.toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

        </div>
      )}

      {!loading && activeTab === 'slow-moving' && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-2xl font-bold text-gray-800">Slow Moving Stock</h3>
            <Button
              type="button"
              onClick={() => {
                const headers = ['Barcode', 'Design', 'Product Group', 'Available Qty', 'Days in Stock', 'Inventory Value'];
                const rows = slowMovingStock.map((item: any) => [
                  item.barcode,
                  item.design,
                  item.productGroup,
                  item.availableQty,
                  item.daysInStock,
                  item.inventoryValue
                ]);
                exportToCSV(`slow-moving-stock-${startDate}-to-${endDate}.csv`, headers, rows);
              }}
              className="px-4 py-2 flex items-center"
            >
              <Download className="w-4 h-4 mr-2" />
              Export to CSV
            </Button>
          </div>
          <div className="overflow-auto max-h-[600px] border border-gray-100 rounded-xl shadow-sm">
            <table className="w-full border-collapse">
              <thead className="sticky top-0 z-10 bg-gray-100/95 backdrop-blur-sm shadow-sm">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Barcode</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Design</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Product Group</th>
                  <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Available Qty</th>
                  <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Days in Stock</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Inventory Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {slowMovingStock.map((item: any, idx: number) => (
                  <tr key={idx} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-mono text-sm">{item.barcode}</td>
                    <td className="px-4 py-3 font-semibold">{item.design}</td>
                    <td className="px-4 py-3">{item.productGroup}</td>
                    <td className="px-4 py-3 text-center">{item.availableQty}</td>
                    <td className="px-4 py-3 text-center font-bold text-red-600">{item.daysInStock} days</td>
                    <td className="px-4 py-3 text-right font-semibold">₹{item.inventoryValue.toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

        </div>
      )}

      {!loading && activeTab === 'customer-analysis' && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
            <div>
              <h3 className="text-2xl font-bold text-gray-800">Customer Analysis</h3>
              <p className="text-sm text-gray-500">Showing top 5,000 customers by total spending</p>
            </div>
            
            <div className="flex flex-1 max-w-md w-full gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
                <Input
                  placeholder="Search by name or mobile..."
                  value={columnFilters['customer_search'] || ''}
                  onChange={(e) => handleColumnFilterChange('customer_search', e.target.value)}
                  className="pl-10"
                />
              </div>
              <Button
                type="button"
                onClick={() => {
                  const headers = ['Rank', 'Customer Id', 'Name', 'Mobile', 'Advance Amt', 'Credit Amt', 'Loyalty Card', 'Loyalty Points', 'Total Purchases', 'Total Visits', 'Last Purchase'];
                  const filtered = customerAnalysis.filter((c: any) => 
                    !columnFilters['customer_search'] || 
                    c.customer_name.toLowerCase().includes(columnFilters['customer_search'].toLowerCase()) ||
                    c.customer_mobile.includes(columnFilters['customer_search'])
                  );
                  const rows = filtered.map((customer: any, idx: number) => [
                    idx + 1,
                    customer.customer_id,
                    customer.customer_name,
                    customer.customer_mobile,
                    customer.advance_balance || 0,
                    customer.credit_balance || 0,
                    customer.card_no || '-',
                    customer.loyalty_points || 0,
                    customer.total_spent || 0,
                    customer.total_invoices || 0,
                    customer.last_purchase ? new Date(customer.last_purchase).toLocaleDateString() : 'N/A'
                  ]);
                  exportToCSV(`customer-analysis-${startDate}-to-${endDate}.csv`, headers, rows);
                }}
                className="px-4 py-2 flex items-center whitespace-nowrap"
              >
                <Download className="w-4 h-4 mr-2" />
                Export CSV
              </Button>
            </div>
          </div>
          <div className="overflow-auto max-h-[600px] border border-gray-100 rounded-xl shadow-sm">
            <table className="w-full border-collapse">
              <thead className="sticky top-0 z-10 bg-gray-100/95 backdrop-blur-sm shadow-sm">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Rank</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Customer Id</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Name</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Mobile</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-blue-600 uppercase">Advance</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-emerald-600 uppercase">Credit</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-orange-600 uppercase">Loyalty Card</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-orange-600 uppercase">Points</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Total Sales</th>
                  <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Visits</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Last Purchase</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {customerAnalysis
                  .filter((c: any) => 
                    !columnFilters['customer_search'] || 
                    c.customer_name.toLowerCase().includes(columnFilters['customer_search'].toLowerCase()) ||
                    c.customer_mobile.includes(columnFilters['customer_search'])
                  )
                  .map((customer: any, idx: number) => (
                    <tr key={idx} className="hover:bg-gray-50">
                      <td className="px-4 py-3 font-bold text-gray-600">{idx + 1}</td>
                      <td className="px-4 py-3 text-xs font-mono text-gray-500">{customer.customer_id.split('-')[0]}...</td>
                      <td 
                        className="px-4 py-3 font-semibold text-blue-600 hover:underline cursor-pointer" 
                        onClick={() => setSelectedCustomerLedgerId(customer.customer_id)}
                      >
                        {customer.customer_name}
                      </td>
                      <td className="px-4 py-3 text-sm">{customer.customer_mobile}</td>
                      <td className="px-4 py-3 text-right font-bold text-blue-600">₹{(customer.advance_balance || 0).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-600">₹{(customer.credit_balance || 0).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-sm font-bold text-orange-600">{customer.card_no || '-'}</td>
                      <td className="px-4 py-3 text-right font-bold text-orange-600">{(customer.loyalty_points || 0).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-right font-bold text-gray-900">₹{(customer.total_spent || 0).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-center">{customer.total_invoices || 0}</td>
                      <td className="px-4 py-3 text-sm">{customer.last_purchase ? new Date(customer.last_purchase).toLocaleDateString() : 'N/A'}</td>
                    </tr>
                  ))}
                {customerAnalysis.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-12 text-center text-gray-400 italic">No customers found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

        </div>
      )}

      {!loading && activeTab === 'customer-credits' && customerCreditsData && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
            <div>
              <h3 className="text-2xl font-bold text-gray-800 font-[Outfit]">Customer Credit & Advance Report</h3>
              <p className="text-sm text-gray-500">Track outstanding coupon and advance balances per customer</p>
            </div>
            
            <div className="flex flex-1 max-w-md w-full gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
                <Input
                  placeholder="Search by name, mobile, or reference..."
                  value={columnFilters['cc_search'] || ''}
                  onChange={(e) => handleColumnFilterChange('cc_search', e.target.value)}
                  className="pl-10"
                />
              </div>
              <Button
                type="button"
                onClick={() => {
                  if (creditSubTab === 'coupons') {
                    const headers = ['Coupon Code', 'Customer Name', 'Mobile', 'Date Issued', 'Status', 'Issued Amount', 'Spent Amount', 'Remaining Balance'];
                    const rows = filteredCoupons.map((c: any) => [
                      c.coupon_code,
                      c.customer_name,
                      c.customer_mobile,
                      new Date(c.created_at).toLocaleDateString(),
                      c.status,
                      c.issued_amount,
                      c.spent_amount,
                      c.balance_amount
                    ]);
                    exportToCSV(`credit-coupons-${startDate}-to-${endDate}.csv`, headers, rows);
                  } else {
                    const headers = ['Receipt/Order #', 'Customer Name', 'Mobile', 'Date Paid', 'Status', 'Paid Amount', 'Used Amount', 'Remaining Balance'];
                    const rows = filteredAdvances.map((a: any) => [
                      a.receipt_number,
                      a.customer_name,
                      a.customer_mobile,
                      new Date(a.created_at).toLocaleDateString(),
                      a.status,
                      a.issued_amount,
                      a.spent_amount,
                      a.balance_amount
                    ]);
                    exportToCSV(`customer-advances-${startDate}-to-${endDate}.csv`, headers, rows);
                  }
                }}
                className="px-4 py-2 flex items-center whitespace-nowrap"
              >
                <Download className="w-4 h-4 mr-2" />
                Export CSV
              </Button>
            </div>
          </div>

          {/* Global Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
            <div className="bg-gradient-to-r from-blue-600 to-indigo-700 p-4 rounded-xl text-white shadow-md">
              <p className="text-xs opacity-80 font-medium uppercase tracking-wider">Total Coupon Balance</p>
              <p className="text-2xl font-bold">₹{(customerCreditsData.summary?.totalCouponBalance || 0).toLocaleString('en-IN')}</p>
            </div>
            <div className="bg-gradient-to-r from-emerald-500 to-teal-600 p-4 rounded-xl text-white shadow-md">
              <p className="text-xs opacity-80 font-medium uppercase tracking-wider">Total Advance Balance</p>
              <p className="text-2xl font-bold">₹{(customerCreditsData.summary?.totalAdvanceBalance || 0).toLocaleString('en-IN')}</p>
            </div>
            <div className="bg-gradient-to-r from-purple-600 to-pink-700 p-4 rounded-xl text-white shadow-md">
              <p className="text-xs opacity-80 font-medium uppercase tracking-wider">Total Outstanding</p>
              <p className="text-2xl font-bold">₹{(customerCreditsData.summary?.totalOutstanding || 0).toLocaleString('en-IN')}</p>
            </div>
          </div>

          {/* Segmented Pill Navigation */}
          <div className="flex border-b border-gray-200 mb-6">
            <button
              onClick={() => { setCreditSubTab('coupons'); setExpandedCreditId(null); }}
              className={`py-3 px-6 font-bold text-sm border-b-2 transition-all flex items-center gap-2 ${
                creditSubTab === 'coupons'
                  ? 'border-blue-600 text-blue-600 font-extrabold'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              <Ticket className="w-4 h-4" /> Credit Coupons Log
            </button>
            <button
              onClick={() => { setCreditSubTab('advances'); setExpandedCreditId(null); }}
              className={`py-3 px-6 font-bold text-sm border-b-2 transition-all flex items-center gap-2 ${
                creditSubTab === 'advances'
                  ? 'border-emerald-600 text-emerald-600 font-extrabold'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              <Banknote className="w-4 h-4" /> Customer Advances Log
            </button>
          </div>

          {creditSubTab === 'coupons' ? (
            <div className="overflow-auto max-h-[600px] border border-gray-100 rounded-xl shadow-sm">
              <table className="w-full border-collapse">
                <thead className="sticky top-0 z-10 bg-gray-100/95 backdrop-blur-sm shadow-sm">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Coupon Code</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Customer</th>
                    <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Date Issued</th>
                    <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Status</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase bg-blue-50/30">Issued</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase bg-blue-50/30">Spent</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-blue-700 uppercase bg-blue-50/50">Balance</th>
                    <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {filteredCoupons.map((c: any, idx: number) => {
                    const isExpanded = expandedCreditId === c.id;
                    return (
                      <React.Fragment key={idx}>
                        <tr className="hover:bg-blue-50/10 transition-colors">
                          <td className="px-4 py-3 font-mono font-bold text-gray-800">{c.coupon_code}</td>
                          <td className="px-4 py-3 cursor-pointer group" onClick={() => setSelectedCustomerLedgerId(c.customer_id)}>
                            <div className="font-bold text-blue-600 group-hover:underline">{c.customer_name}</div>
                            <div className="text-xs text-gray-500 font-mono">{c.customer_mobile}</div>
                          </td>
                          <td className="px-4 py-3 text-center text-sm text-gray-600">
                            {new Date(c.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                              c.status === 'active' || c.status === 'Active' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-700'
                            }`}>
                              {(c.status || 'spent').toUpperCase()}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right text-sm font-semibold">₹{Number(c.issued_amount).toLocaleString('en-IN')}</td>
                          <td className="px-4 py-3 text-right text-sm text-red-600">₹{Number(c.spent_amount).toLocaleString('en-IN')}</td>
                          <td className="px-4 py-3 text-right text-sm font-black text-blue-700 bg-blue-50/10">₹{Number(c.balance_amount).toLocaleString('en-IN')}</td>
                          <td className="px-4 py-3 text-center">
                            <Button
                              variant="outline"
                              size="sm"
                              className={`px-3 py-1 flex items-center justify-center gap-1 mx-auto text-xs ${
                                isExpanded ? 'bg-blue-600 text-white hover:bg-blue-700' : 'hover:bg-blue-50 text-blue-600'
                              }`}
                              onClick={() => setExpandedCreditId(isExpanded ? null : c.id)}
                            >
                              <Timer className="w-3.5 h-3.5" />
                              {isExpanded ? 'Hide Logs' : 'View Logs'}
                            </Button>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-blue-50/30">
                            <td colSpan={8} className="px-6 py-4">
                              <div className="bg-white rounded-xl border border-blue-100 p-4 shadow-sm max-w-4xl">
                                <h4 className="font-bold text-blue-800 text-xs uppercase tracking-wider mb-4 flex items-center gap-2">
                                  <Info className="w-4 h-4" /> Coupon transaction Details & Log
                                </h4>
                                {c.transactions && c.transactions.length > 0 ? (
                                  <div className="relative border-l-2 border-blue-100 pl-6 space-y-4">
                                    {c.transactions.map((t: any, tIdx: number) => (
                                      <div key={tIdx} className="relative flex items-center justify-between">
                                        <div className="absolute -left-[29px] w-3 h-3 bg-blue-500 rounded-full border-2 border-white"></div>
                                        <div>
                                          <div className="text-sm font-bold text-gray-800">
                                            Applied on Invoice: <span className="font-mono text-blue-600 font-bold">{t.invoice_number}</span>
                                          </div>
                                          <div className="text-[10px] text-gray-500 font-medium">
                                            {new Date(t.applied_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                          </div>
                                        </div>
                                        <div className="text-sm font-black text-red-600 bg-red-50 px-2 py-0.5 rounded">
                                          -₹{Number(t.amount_applied).toLocaleString('en-IN')}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="text-xs text-gray-400 italic">No usage transaction logs found. This coupon has not been applied to any invoices yet.</div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                  {filteredCoupons.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-20 text-center text-gray-400 italic">No credit coupons found for the selected filters.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-auto max-h-[600px] border border-gray-100 rounded-xl shadow-sm">
              <table className="w-full border-collapse">
                <thead className="sticky top-0 z-10 bg-gray-100/95 backdrop-blur-sm shadow-sm">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Receipt/Order #</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Customer</th>
                    <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Date Paid</th>
                    <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Status</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase bg-emerald-50/30">Paid Amt</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase bg-emerald-50/30">Used Amt</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-emerald-700 uppercase bg-emerald-50/50">Balance</th>
                    <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {filteredAdvances.map((a: any, idx: number) => {
                    const isExpanded = expandedCreditId === a.id;
                    return (
                      <React.Fragment key={idx}>
                        <tr className="hover:bg-emerald-50/10 transition-colors">
                          <td className="px-4 py-3 font-mono font-bold text-gray-800">{a.receipt_number}</td>
                          <td className="px-4 py-3 cursor-pointer group" onClick={() => setSelectedCustomerLedgerId(a.customer_id)}>
                            <div className="font-bold text-blue-600 group-hover:underline">{a.customer_name}</div>
                            <div className="text-xs text-gray-500 font-mono">{a.customer_mobile}</div>
                          </td>
                          <td className="px-4 py-3 text-center text-sm text-gray-600">
                            {new Date(a.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                              a.status === 'active' || a.status === 'Active' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-700'
                            }`}>
                              {(a.status || 'spent').toUpperCase()}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right text-sm font-semibold">₹{Number(a.issued_amount).toLocaleString('en-IN')}</td>
                          <td className="px-4 py-3 text-right text-sm text-red-600">₹{Number(a.spent_amount).toLocaleString('en-IN')}</td>
                          <td className="px-4 py-3 text-right text-sm font-black text-emerald-700 bg-emerald-50/10">₹{Number(a.balance_amount).toLocaleString('en-IN')}</td>
                          <td className="px-4 py-3 text-center">
                            <Button
                              variant="outline"
                              size="sm"
                              className={`px-3 py-1 flex items-center justify-center gap-1 mx-auto text-xs ${
                                isExpanded ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'hover:bg-emerald-50 text-emerald-600'
                              }`}
                              onClick={() => setExpandedCreditId(isExpanded ? null : a.id)}
                            >
                              <Timer className="w-3.5 h-3.5" />
                              {isExpanded ? 'Hide Logs' : 'View Logs'}
                            </Button>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-emerald-50/30">
                            <td colSpan={8} className="px-6 py-4">
                              <div className="bg-white rounded-xl border border-emerald-100 p-4 shadow-sm max-w-4xl">
                                <h4 className="font-bold text-emerald-800 text-xs uppercase tracking-wider mb-4 flex items-center gap-2">
                                  <Info className="w-4 h-4" /> Advance transaction Details & Log
                                </h4>
                                {a.transactions && a.transactions.length > 0 ? (
                                  <div className="relative border-l-2 border-emerald-100 pl-6 space-y-4">
                                    {a.transactions.map((t: any, tIdx: number) => (
                                      <div key={tIdx} className="relative flex items-center justify-between">
                                        <div className="absolute -left-[29px] w-3 h-3 bg-emerald-500 rounded-full border-2 border-white"></div>
                                        <div>
                                          <div className="text-sm font-bold text-gray-800">
                                            Applied to Invoice: <span className="font-mono text-emerald-600 font-bold">{t.invoice_number}</span>
                                          </div>
                                          <div className="text-[10px] text-gray-500 font-medium">
                                            {new Date(t.applied_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                          </div>
                                        </div>
                                        <div className="text-sm font-black text-red-600 bg-red-50 px-2 py-0.5 rounded">
                                          -₹{Number(t.amount_applied).toLocaleString('en-IN')}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="text-xs text-gray-400 italic">No usage transaction logs found. This advance has not been applied to any invoices yet.</div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                  {filteredAdvances.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-20 text-center text-gray-400 italic">No customer advances found for the selected filters.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {!loading && activeTab === 'floorwise-sales' && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-2xl font-bold text-gray-800">Floor-wise Sales Analysis</h3>
            <Button
              type="button"
              onClick={() => {
                const headers = ['Floor', 'Total Sales', 'Invoice Count', 'Avg Invoice Value', 'Total Discount'];
                const rows = floorwiseSales.map((floor: any) => [
                  floor.floor,
                  floor.totalSales,
                  floor.invoiceCount,
                  floor.totalSales / floor.invoiceCount,
                  floor.totalDiscount
                ]);
                exportToCSV(`floorwise-sales-${startDate}-to-${endDate}.csv`, headers, rows);
              }}
              className="px-4 py-2 flex items-center"
            >
              <Download className="w-4 h-4 mr-2" />
              Export to CSV
            </Button>
          </div>
          <div className="overflow-auto max-h-[600px] border border-gray-100 rounded-xl shadow-sm">
            <table className="w-full border-collapse">
              <thead className="sticky top-0 z-10 bg-gray-100/95 backdrop-blur-sm shadow-sm">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Floor</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Total Sales</th>
                  <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Invoice Count</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Avg Invoice Value</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Total Discount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {floorwiseSales.map((floor: any, idx: number) => (
                  <tr key={idx} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-semibold">{floor.floor}</td>
                    <td className="px-4 py-3 text-right font-bold text-green-600">₹{floor.totalSales.toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-center">{floor.invoiceCount}</td>
                    <td className="px-4 py-3 text-right">₹{(floor.totalSales / floor.invoiceCount).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</td>
                    <td className="px-4 py-3 text-right text-red-600">₹{floor.totalDiscount.toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

        </div>
      )}

      {!loading && activeTab === 'pending-payments' && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-2xl font-bold text-gray-800">Pending Payments</h3>
            {filteredPendingPayments.length > 0 && (
              <Button
                type="button"
                onClick={() => {
                  const headers = [
                    'Invoice', 'Date', 'Customer', 'Mobile', 
                    'Net Amount', 'Paid', 'Pending', 'Status'
                  ];
                  const rows = filteredPendingPayments.map((inv: any) => [
                    inv.invoice_number,
                    new Date(inv.invoice_date).toLocaleDateString(),
                    inv.customer_name,
                    inv.customer_mobile,
                    (Number(inv.net_payable) || 0).toFixed(2),
                    (Number(inv.amount_paid) || 0).toFixed(2),
                    (Number(inv.amount_pending) || 0).toFixed(2),
                    inv.payment_status || 'pending'
                  ]);
                  exportToCSV(`pending-payments-${startDate}-to-${endDate}.csv`, headers, rows);
                }}
                className="px-4 py-2 flex items-center"
              >
                <Download className="w-4 h-4 mr-2" />
                Export to CSV
              </Button>
            )}
          </div>
          {filteredPendingPayments.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <p className="text-lg">No pending payments</p>
              <p className="text-sm">All invoices are fully paid</p>
            </div>
          ) : (
            <>
              <div className="mb-6 bg-red-50 border-2 border-red-200 rounded-lg p-4">
                <p className="text-sm text-red-600">Total Pending Amount</p>
                <p className="text-3xl font-bold text-red-700">
                  ₹{filteredPendingPayments.reduce((sum: number, inv: any) => sum + (Number(inv.amount_pending) || 0), 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
              </div>
              <div className="overflow-auto max-h-[600px] border border-gray-100 rounded-xl shadow-sm">
                <table className="w-full border-collapse">
                  <thead className="sticky top-0 z-10 bg-gray-100/95 backdrop-blur-sm shadow-sm">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">
                        <span>Invoice</span>
                        <TableSearchInput placeholder="Inv #" value={columnFilters['pinv'] || ''} onChange={(val) => handleColumnFilterChange('pinv', val)} />
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Date</th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">
                        <span>Customer</span>
                        <TableSearchInput placeholder="Name" value={columnFilters['pcust'] || ''} onChange={(val) => handleColumnFilterChange('pcust', val)} />
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">
                        <span>Mobile</span>
                        <TableSearchInput placeholder="Mobile" value={columnFilters['pmob'] || ''} onChange={(val) => handleColumnFilterChange('pmob', val)} />
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Net Amount</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Paid</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-red-600 uppercase bg-red-50/50">Pending</th>
                      <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {filteredPendingPayments.map((invoice: any) => (
                      <React.Fragment key={invoice.id}>
                        <tr className="hover:bg-red-50">
                          <td className="px-4 py-3 font-semibold">{invoice.invoice_number}</td>
                          <td className="px-4 py-3">{new Date(invoice.invoice_date).toLocaleDateString()}</td>
                          <td className="px-4 py-3 font-semibold text-blue-600 hover:underline cursor-pointer" onClick={() => setSelectedCustomerLedgerId(invoice.customer_id)}>
                            {invoice.customer_name}
                          </td>
                          <td className="px-4 py-3">{invoice.customer_mobile}</td>
                          <td className="px-4 py-3 text-right">₹{(Number(invoice.net_payable) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          <td className="px-4 py-3 text-right text-green-600">₹{(Number(invoice.amount_paid) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          <td className="px-4 py-3 text-right font-bold text-red-600 bg-red-50/50">₹{(Number(invoice.amount_pending) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          <td className="px-4 py-3 text-center">
                            {invoice.payment_status === 'partial' ? (
                              <span className="bg-yellow-100 text-yellow-800 px-2 py-1 rounded text-xs font-semibold">Partial</span>
                            ) : (
                              <span className="bg-red-100 text-red-800 px-2 py-1 rounded text-xs font-semibold">Pending</span>
                            )}
                          </td>
                        </tr>
                        {paymentReceipts[invoice.id] && paymentReceipts[invoice.id].length > 0 && (
                          <tr>
                            <td colSpan={8} className="px-4 py-2 bg-blue-50">
                              <div className="text-sm">
                                <p className="font-semibold text-blue-800 mb-2">Payment History:</p>
                                <div className="space-y-1">
                                  {paymentReceipts[invoice.id].map((receipt: any) => (
                                    <div key={receipt.id} className="flex justify-between items-center bg-white p-2 rounded border border-blue-200">
                                      <div className="flex gap-4">
                                        <span className="font-semibold text-blue-600">{receipt.receipt_number}</span>
                                        <span className="text-gray-600">{new Date(receipt.receipt_date).toLocaleDateString()}</span>
                                        <span className="bg-blue-100 text-blue-800 px-2 py-0.5 rounded text-xs">{receipt.payment_mode}</span>
                                        {receipt.reference_number && (
                                          <span className="text-gray-500 text-xs">Ref: {receipt.reference_number}</span>
                                        )}
                                      </div>
                                      <span className="font-bold text-green-600">₹{(Number(receipt.amount_received) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>

            </>
          )}
        </div>
      )}

      {!loading && activeTab === 'defective-stock' && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-2xl font-bold text-gray-800">Defective Stock Report</h3>
            {defectiveStock.length > 0 && (
              <Button
                type="button"
                onClick={() => {
                  const headers = ['Date', 'Barcode', 'Quantity', 'Reason', 'Notes'];
                  const rows = defectiveStock.map((item: any) => [
                    new Date(item.marked_at).toLocaleDateString(),
                    item.barcode,
                    item.quantity,
                    item.reason,
                    item.notes || ''
                  ]);
                  exportToCSV(`defective-stock-${startDate}-to-${endDate}.csv`, headers, rows);
                }}
                className="px-4 py-2 flex items-center"
              >
                <Download className="w-4 h-4 mr-2" />
                Export to CSV
              </Button>
            )}
          </div>
          {defectiveStock.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <p className="text-lg">No defective stock records</p>
              <p className="text-sm">All inventory is in good condition</p>
            </div>
          ) : (
            <>
              <div className="mb-6 bg-red-50 border-2 border-red-200 rounded-lg p-4">
                <p className="text-sm text-red-600">Total Defective Items</p>
                <p className="text-3xl font-bold text-red-700">
                  {defectiveStock.reduce((sum: number, item: any) => sum + (item.quantity || 0), 0)} units
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                <div className="bg-orange-50 border border-orange-200 rounded-lg p-4">
                  <p className="text-sm text-orange-600">Unique Items</p>
                  <p className="text-2xl font-bold text-orange-700">{defectiveStock.length}</p>
                </div>
                <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                  <p className="text-sm text-red-600">Most Common Reason</p>
                  <p className="text-lg font-bold text-red-700">
                    {defectiveStock.length > 0
                      ? (() => {
                          const reasonCounts = defectiveStock.reduce((acc: any, item: any) => {
                            acc[item.reason] = (acc[item.reason] || 0) + 1;
                            return acc;
                          }, {});
                          const mostCommon = Object.entries(reasonCounts).sort((a: any, b: any) => b[1] - a[1])[0];
                          return mostCommon ? mostCommon[0] : 'N/A';
                        })()
                      : 'N/A'}
                  </p>
                </div>
                <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                  <p className="text-sm text-yellow-600">Date Range</p>
                  <p className="text-sm font-bold text-yellow-700">
                    {new Date(startDate).toLocaleDateString()} - {new Date(endDate).toLocaleDateString()}
                  </p>
                </div>
              </div>

              <div className="overflow-auto max-h-[600px] border border-gray-100 rounded-xl shadow-sm">
                <table className="w-full border-collapse">
                  <thead className="sticky top-0 z-10 bg-gray-100/95 backdrop-blur-sm shadow-sm">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Date</th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Barcode</th>
                      <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Quantity</th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Reason</th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {defectiveStock.map((item: any) => (
                      <tr key={item.id} className="hover:bg-red-50">
                        <td className="px-4 py-3">{new Date(item.marked_at).toLocaleDateString()}</td>
                        <td className="px-4 py-3 font-semibold">{item.barcode}</td>
                        <td className="px-4 py-3 text-center font-bold text-red-600">{item.quantity}</td>
                        <td className="px-4 py-3">
                          <span className="bg-red-100 text-red-800 px-2 py-1 rounded text-xs font-semibold">
                            {item.reason}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">{item.notes || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

            </>
          )}
        </div>
      )}

      {activeTab === 'salesman-report' && (
        <SalesmanReport />
      )}

      {!loading && activeTab === 'product-group-analysis' && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-2xl font-bold text-gray-800">Product Group Analysis</h3>
            {productGroupAnalysis.length > 0 && (
              <Button
                type="button"
                onClick={() => {
                  const headers = ['Product Group', 'Total Come (In)', 'Total Sail (Out)', 'Remaining Stock', 'Stock %'];
                  const rows = productGroupAnalysis.map((g: any) => [
                    g.name,
                    g.totalIn,
                    g.totalOut,
                    g.remaining,
                    g.totalIn > 0 ? ((g.remaining / g.totalIn) * 100).toFixed(2) + '%' : '0%'
                  ]);
                  exportToCSV(`product-group-analysis-${startDate}-to-${endDate}.csv`, headers, rows);
                }}
                className="px-4 py-2 flex items-center"
              >
                <Download className="w-4 h-4 mr-2" />
                Export to CSV
              </Button>
            )}
          </div>
          {productGroupAnalysis.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <p className="text-lg">No data available for the selected filters</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
                <div className="bg-gradient-to-r from-blue-500 to-indigo-600 p-6 rounded-lg text-white">
                  <p className="text-sm opacity-90">Total Inward Units</p>
                  <p className="text-3xl font-bold">
                    {productGroupAnalysis.reduce((sum: number, g: any) => sum + g.totalIn, 0).toLocaleString()}
                  </p>
                </div>
                <div className="bg-gradient-to-r from-green-500 to-emerald-600 p-6 rounded-lg text-white">
                  <p className="text-sm opacity-90">Total Sold Units</p>
                  <p className="text-3xl font-bold">
                    {productGroupAnalysis.reduce((sum: number, g: any) => sum + g.totalOut, 0).toLocaleString()}
                  </p>
                </div>
                <div className="bg-gradient-to-r from-orange-500 to-amber-600 p-6 rounded-lg text-white">
                  <p className="text-sm opacity-90">Remaining Balance</p>
                  <p className="text-3xl font-bold">
                    {productGroupAnalysis.reduce((sum: number, g: any) => sum + g.remaining, 0).toLocaleString()}
                  </p>
                </div>
              </div>

              <div className="overflow-auto max-h-[600px] border border-gray-100 rounded-xl shadow-sm">
                <table className="w-full border-collapse">
                  <thead className="sticky top-0 z-10 bg-gray-100/95 backdrop-blur-sm shadow-sm">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Product Group</th>
                      <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Total Come (In)</th>
                      <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Total Sail (Out)</th>
                      <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Remaining Stock</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Stock %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {productGroupAnalysis.map((group: any, idx: number) => {
                      const stockPercentage = group.totalIn > 0 ? (group.remaining / group.totalIn) * 100 : 0;
                      return (
                        <tr key={idx} className="hover:bg-gray-50">
                          <td className="px-4 py-3 font-semibold text-gray-800">{group.name}</td>
                          <td className="px-4 py-3 text-center font-bold text-blue-600">{group.totalIn.toLocaleString()}</td>
                          <td className="px-4 py-3 text-center font-bold text-green-600">{group.totalOut.toLocaleString()}</td>
                          <td className="px-4 py-3 text-center font-bold text-orange-600">{group.remaining.toLocaleString()}</td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <div className="w-24 bg-gray-200 rounded-full h-2">
                                <div 
                                  className={`h-2 rounded-full ${stockPercentage > 20 ? 'bg-green-500' : 'bg-red-500'}`}
                                  style={{ width: `${Math.min(100, stockPercentage)}%` }}
                                ></div>
                              </div>
                              <span className="text-xs font-medium text-gray-600">{stockPercentage.toFixed(1)}%</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

            </>
          )}
        </div>
      )}

      {!loading && activeTab === 'purchase-return-analysis' && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-2xl font-bold text-gray-800 font-[Outfit]">Purchase Return Analysis (Item Wise)</h3>
            {purchaseReturnAnalysis.length > 0 && (
              <Button
                type="button"
                onClick={() => {
                  const headers = [
                    'Return #', 'Date', 'Vendor', 'Barcode', 'Design', 'Qty',
                    'HSN', 'Product', 'Condition', 'Base Cost', 'Item Disc', 'Ledger Adj.', 'Eff. Taxable', 'GST %', 'GST Amt', 'Net Total'
                  ];
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  const rows = purchaseReturnAnalysis.map((item: any) => {
                    const rawBaseCost = (item.cost || 0) * (item.quantity || 1);
                    const itemDiscountPercent = parseFloat(item.discount || 0);
                    const itemDiscountAmt = (rawBaseCost * itemDiscountPercent) / 100;
                    const originalTaxable = rawBaseCost - itemDiscountAmt;

                    const gstRate = item.gst_logic === 'FLAT_5' ? 5 : (item.mrp < 2500 ? 5 : 18);
                    const originalGstAmount = (originalTaxable * gstRate) / 100;
                    
                    // cost_val represents the true final Net Total for this row (inclusive of Ledger Discounts, Freight, and GST differences)
                    const totalForRow = item.cost_val ? parseFloat(item.cost_val) : (originalTaxable + originalGstAmount);
                    
                    const effectiveTaxable = totalForRow / (1 + (gstRate / 100));
                    const ledgerAdjustments = originalTaxable - effectiveTaxable; // Represents smeared Ledger Discount and Freight
                    const gstAmount = totalForRow - effectiveTaxable;

                    return [
                      item.purchase_return?.return_number,
                      new Date(item.purchase_return?.return_date).toLocaleDateString(),
                      item.purchase_return?.vendor?.name,
                      item.barcode_id,
                      item.design_no,
                      item.quantity || 1,
                      item.hsn_code || '-',
                      item.product_group?.name,
                      item.condition,
                      rawBaseCost.toFixed(2),
                      itemDiscountAmt.toFixed(2),
                      ledgerAdjustments > 0 ? '-' + ledgerAdjustments.toFixed(2) : Math.abs(ledgerAdjustments).toFixed(2),
                      effectiveTaxable.toFixed(2),
                      gstRate + '%',
                      gstAmount.toFixed(2),
                      totalForRow.toFixed(2)
                    ];
                  });
                  exportToCSV(`purchase-return-analysis-${startDate}-to-${endDate}.csv`, headers, rows);
                }}
                className="px-4 py-2 flex items-center"
              >
                <Download className="w-4 h-4 mr-2" />
                Export to CSV
              </Button>
            )}
          </div>
          
          {purchaseReturnAnalysis.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
              <div className="bg-red-50 p-4 rounded-lg border border-red-100 flex items-center justify-between shadow-sm hover:shadow-md transition-shadow">
                <div>
                  <p className="text-xs text-red-600 font-black uppercase tracking-widest mb-1">Total Return Qty</p>
                  <p className="text-3xl font-black text-red-800">
                    {purchaseReturnAnalysis.reduce((sum: number, item: any) => sum + (item.quantity || 1), 0)}
                  </p>
                </div>
                <Package className="w-10 h-10 text-red-200" />
              </div>
              <div className="bg-orange-50 p-4 rounded-lg border border-orange-100 flex items-center justify-between shadow-sm hover:shadow-md transition-shadow">
                <div>
                  <p className="text-xs text-orange-600 font-black uppercase tracking-widest mb-1">Total Return Amount</p>
                  <p className="text-3xl font-black text-orange-800">
                    ₹{purchaseReturnAnalysis.reduce((sum: number, item: any) => {
                      if (item.cost_val) return sum + parseFloat(item.cost_val);
                      const rawBaseCost = (item.cost || 0) * (item.quantity || 1);
                      const itemDiscountPercent = parseFloat(item.discount || 0);
                      const itemDiscountAmt = (rawBaseCost * itemDiscountPercent) / 100;
                      const originalTaxable = rawBaseCost - itemDiscountAmt;
                      const gstRate = item.gst_logic === 'FLAT_5' ? 5 : (item.mrp < 2500 ? 5 : 18);
                      const gstAmount = (originalTaxable * gstRate) / 100;
                      return sum + originalTaxable + gstAmount;
                    }, 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </p>
                </div>
                <DollarSign className="w-10 h-10 text-orange-200" />
              </div>
            </div>
          )}

          {purchaseReturnAnalysis.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <p className="text-lg">No return items found for the selected period</p>
            </div>
          ) : (
            <div className="overflow-auto max-h-[600px] border border-gray-100 rounded-xl shadow-sm">
              <table className="w-full border-collapse">
                <thead className="sticky top-0 z-10 bg-gray-100/95 backdrop-blur-sm shadow-sm">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Return #</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Date</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Vendor</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Barcode</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Design</th>
                    <th className="px-4 py-3 text-center text-xs font-bold text-emerald-700 uppercase font-[Outfit]">Qty</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase font-[Outfit] text-red-600">HSN</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Product</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Condition</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Base Cost</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Item Disc</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Ledger Adj.</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Eff. Taxable</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">GST %</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">GST Amt</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Net Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                  {purchaseReturnAnalysis.map((item: any, idx: number) => {
                    const rawBaseCost = (item.cost || 0) * (item.quantity || 1);
                    const itemDiscountPercent = parseFloat(item.discount || 0);
                    const itemDiscountAmt = (rawBaseCost * itemDiscountPercent) / 100;
                    const originalTaxable = rawBaseCost - itemDiscountAmt;

                    const gstRate = item.gst_logic === 'FLAT_5' ? 5 : (item.mrp < 2500 ? 5 : 18);
                    const originalGstAmount = (originalTaxable * gstRate) / 100;
                    
                    const totalForRow = item.cost_val ? parseFloat(item.cost_val) : (originalTaxable + originalGstAmount);
                    const effectiveTaxable = totalForRow / (1 + (gstRate / 100));
                    const ledgerAdjustments = originalTaxable - effectiveTaxable;
                    const gstAmount = totalForRow - effectiveTaxable;

                    return (
                      <tr key={idx} className="hover:bg-gray-50">
                        <td className="px-4 py-3 font-semibold text-gray-800">{item.purchase_return?.return_number}</td>
                        <td className="px-4 py-3 text-sm">
                          {new Date(item.purchase_return?.return_date).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3 text-sm">{item.purchase_return?.vendor?.name}</td>
                        <td className="px-4 py-3 text-sm font-mono">{item.barcode_id}</td>
                        <td className="px-4 py-3 font-bold text-gray-800">{item.design_no}</td>
                        <td className="px-4 py-3 text-center font-black text-emerald-700">{item.quantity || 1}</td>
                        <td className="px-4 py-3 font-bold text-red-600 bg-red-50/50">{item.hsn_code || '-'}</td>
                        <td className="px-4 py-3 text-sm text-gray-600">{item.product_group?.name}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-1 rounded-full text-[10px] font-bold uppercase ${
                            item.condition === 'defective' ? 'bg-red-100 text-red-700' : 'bg-orange-100 text-orange-700'
                          }`}>
                            {item.condition}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-gray-600">
                          ₹{rawBaseCost.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="px-4 py-3 text-right text-xs text-orange-500">
                          {itemDiscountAmt > 0 ? '-' : ''}₹{Math.abs(itemDiscountAmt).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="px-4 py-3 text-right text-xs text-red-500 font-medium">
                          {ledgerAdjustments > 0 ? '-' : (ledgerAdjustments < 0 ? '+' : '')}₹{Math.abs(ledgerAdjustments).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-gray-800">
                          ₹{effectiveTaxable.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="px-4 py-3 text-right text-xs">
                          {gstRate}%
                        </td>
                        <td className="px-4 py-3 text-right text-xs text-blue-600">
                          ₹{gstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-emerald-700">
                          ₹{totalForRow.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {!loading && activeTab === 'purchase-analysis' && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-2xl font-bold text-gray-800 font-[Outfit]">Purchase Analysis (Item Wise)</h3>
            {purchaseAnalysis.length > 0 && (
              <Button
                type="button"
                onClick={() => {
                  const headers = [
                    'PO #', 'Invoice #', 'Date', 'Vendor', 'Barcode(s)', 'Design', 
                    'Color', 'Size', 'HSN', 'Qty', 'Unit Cost', 'Total Cost', 'MRP', 'Margin %'
                  ];
                  const rows = purchaseAnalysis.map((item: any) => [
                    item.po_number || 'N/A',
                    item.po_invoice_number || 'N/A',
                    item.po_date ? new Date(item.po_date).toLocaleDateString() : 'N/A',
                    item.vendor_name || 'N/A',
                    item.barcode || 'N/A',
                    item.design_no,
                    item.color || '-',
                    item.size || '-',
                    item.hsn || '-',
                    item.quantity,
                    (Number(item.cost) || 0).toFixed(2),
                    (Number(item.totalCost) || 0).toFixed(2),
                    (Number(item.mrp) || 0).toFixed(2),
                    (Number(item.margin) || 0).toFixed(2) + '%'
                  ]);
                  exportToCSV(`purchase-analysis-${startDate}-to-${endDate}.csv`, headers, rows);
                }}
                className="px-4 py-2 flex items-center"
              >
                <Download className="w-4 h-4 mr-2" />
                Export to CSV
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
            <div className="bg-gradient-to-r from-blue-600 to-indigo-700 p-6 rounded-xl text-white shadow-lg">
              <p className="text-sm opacity-80 mb-1">Total Purchase Cost</p>
              <p className="text-3xl font-bold">₹{purchaseAnalysisSummary.totalCost.toLocaleString('en-IN')}</p>
            </div>
            <div className="bg-gradient-to-r from-emerald-500 to-teal-600 p-6 rounded-xl text-white shadow-lg">
              <p className="text-sm opacity-80 mb-1">Total MRP Value</p>
              <p className="text-3xl font-bold">₹{purchaseAnalysisSummary.totalMRP.toLocaleString('en-IN')}</p>
            </div>
            <div className="bg-gradient-to-r from-purple-500 to-pink-600 p-6 rounded-xl text-white shadow-lg">
              <p className="text-sm opacity-80 mb-1">Total Items</p>
              <p className="text-3xl font-bold">{purchaseAnalysisSummary.totalItems}</p>
            </div>
          </div>

          {purchaseAnalysis.length === 0 ? (
            <div className="text-center py-12 text-gray-500 bg-gray-50 rounded-xl border border-dashed border-gray-300">
              <p className="text-lg">No purchase items found for the selected period</p>
            </div>
          ) : (
            <div className="overflow-auto max-h-[600px] border border-gray-100 rounded-xl shadow-sm">
              <table className="w-full border-collapse">
                <thead className="sticky top-0 z-10 bg-gray-100/95 backdrop-blur-sm shadow-sm">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">PO / Inv #</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Date</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Vendor</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Barcode / Design</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Color</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Size</th>
                    <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">HSN</th>
                    <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Qty</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Unit Cost</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Total Cost</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">MRP</th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Margin %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {purchaseAnalysis.map((item: any, idx: number) => (
                    <tr key={idx} className="hover:bg-blue-50/30 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-gray-800">{item.po_number || 'N/A'}</div>
                        <div className="text-[10px] text-gray-500 font-mono italic">{item.po_invoice_number}</div>
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-600">
                        {item.po_date ? new Date(item.po_date).toLocaleDateString() : 'N/A'}
                      </td>
                      <td className="px-4 py-3 text-sm font-medium text-gray-700">{item.vendor_name}</td>
                      <td className="px-4 py-3">
                        <div className="text-xs font-mono text-blue-600 max-w-[200px] truncate" title={item.barcode}>{item.barcode}</div>
                        <div className="font-bold text-gray-800">{item.design_no}</div>
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-600">{item.color || '-'}</td>
                      <td className="px-4 py-3 text-sm text-gray-600">{item.size || '-'}</td>
                      <td className="px-4 py-3 text-sm font-mono text-gray-500">{item.hsn || '-'}</td>
                      <td className="px-4 py-3 text-center font-bold text-gray-800">{item.quantity}</td>
                      <td className="px-4 py-3 text-right text-sm">₹{item.cost.toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-right text-sm font-bold text-gray-900">₹{item.totalCost.toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-right text-sm font-medium">₹{item.mrp.toLocaleString('en-IN')}</td>
                      <td className={`px-4 py-3 text-right text-sm font-bold ${item.margin > 20 ? 'text-green-600' : 'text-orange-600'}`}>
                        {item.margin.toFixed(2)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {!loading && activeTab === 'sales-return-analysis' && salesReturnSummary && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-2xl font-bold text-gray-800">Sales Return Analysis</h3>
            <Button
              type="button"
              onClick={() => {
                const headers = ['Return #', 'Date', 'Invoice #', 'Customer', 'Qty', 'Amount', 'Credit Coupon Amt', 'Credit Coupon No', 'Discount', 'Loyalty', 'Reason', 'Salesman', 'Status'];
                const rows = filteredSalesReturnAnalysis.map((r: any) => [
                  r.return_number,
                  new Date(r.return_date).toLocaleDateString(),
                  r.invoice_number,
                  r.customer_name,
                  r.total_quantity || 0,
                  Math.round(Number(r.total_return_amount || 0)),
                  r.credit_coupon_amount || 0,
                  r.credit_coupon_no || '',
                  r.total_discount_amount || 0,
                  r.total_loyalty_amount || 0,
                  r.return_reason,
                  r.salesman_name,
                  r.status
                ]);
                exportToCSV(`sales-return-analysis-${startDate}-to-${endDate}.csv`, headers, rows);
              }}
              className="px-4 py-2 flex items-center"
            >
              <Download className="w-4 h-4 mr-2" />
              Export to CSV
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
            <div className="bg-gradient-to-r from-red-500 to-rose-600 p-4 rounded-xl text-white shadow-md">
              <p className="text-xs opacity-80 font-medium">Total Return Amount</p>
              <p className="text-2xl font-bold">₹{filteredSalesReturnSummary.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
            </div>
            <div className="bg-gradient-to-r from-blue-500 to-indigo-600 p-4 rounded-xl text-white shadow-md">
              <p className="text-xs opacity-80 font-medium">Return Count</p>
              <p className="text-2xl font-bold">{filteredSalesReturnSummary.count.toLocaleString()}</p>
            </div>
            <div className="bg-gradient-to-r from-amber-500 to-orange-600 p-4 rounded-xl text-white shadow-md">
              <p className="text-xs opacity-80 font-medium">Total Qty Returned</p>
              <p className="text-2xl font-bold">{(filteredSalesReturnSummary.totalQty || 0).toLocaleString()}</p>
            </div>
          </div>

          <div className="overflow-auto max-h-[600px] border border-gray-100 rounded-xl shadow-sm">
            <table className="w-full border-collapse">
              <thead className="sticky top-0 z-10 bg-gray-100/95 backdrop-blur-sm shadow-sm">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">
                    <span>Return #</span>
                    <TableSearchInput placeholder="Return #" value={columnFilters['rno'] || ''} onChange={(val) => handleColumnFilterChange('rno', val)} />
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Date</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">
                    <span>Invoice #</span>
                    <TableSearchInput placeholder="Inv #" value={columnFilters['rinv'] || ''} onChange={(val) => handleColumnFilterChange('rinv', val)} />
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">
                    <span>Customer</span>
                    <TableSearchInput placeholder="Name" value={columnFilters['rcust'] || ''} onChange={(val) => handleColumnFilterChange('rcust', val)} />
                  </th>
                  <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Qty</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Amount</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Coupon Amt</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Coupon No</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Discount</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Loyalty</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Reason</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Salesman</th>
                  <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredSalesReturnAnalysis.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-8 text-center text-gray-500">No sales return records found.</td>
                  </tr>
                ) : (
                  filteredSalesReturnAnalysis.map((ret: any) => (
                    <tr key={ret.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3 font-semibold text-gray-800">{ret.return_number}</td>
                      <td className="px-4 py-3 text-sm">{new Date(ret.return_date).toLocaleDateString()}</td>
                      <td className="px-4 py-3 text-sm font-mono text-blue-600">{ret.invoice_number || '-'}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{ret.customer_name}</div>
                        <div className="text-[10px] text-gray-500">{ret.customer_mobile}</div>
                      </td>
                      <td className="px-4 py-3 text-center font-bold">{ret.total_quantity || 0}</td>
                      <td className="px-4 py-3 text-right font-bold text-red-600">₹{Math.round(Number(ret.total_return_amount)).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-right font-bold text-green-600">₹{Math.round(Number(ret.credit_coupon_amount || 0)).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-sm font-mono text-gray-600">{ret.credit_coupon_no || '-'}</td>
                      <td className="px-4 py-3 text-right text-orange-600">₹{parseFloat(ret.total_discount_amount || 0).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-right text-purple-600">₹{parseFloat(ret.total_loyalty_amount || 0).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-sm italic text-gray-600">{ret.return_reason || 'No reason specified'}</td>
                      <td className="px-4 py-3 text-sm">{ret.salesman_name || '-'}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`px-2 py-1 rounded-full text-[10px] font-bold uppercase ${
                          ret.status === 'completed' ? 'bg-green-100 text-green-700' : 
                          ret.status === 'pending' ? 'bg-yellow-100 text-yellow-700' : 'bg-gray-100 text-gray-700'
                        }`}>
                          {ret.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            {salesReturnDataRaw?.hasMore && (
              <div className="p-4 flex justify-center bg-white border-t">
                <Button 
                  type="button"
                  variant="outline" 
                  onClick={() => setReturnPage(p => p + 1)}
                  className="flex items-center gap-2 hover:bg-rose-50 border-rose-200 text-rose-700"
                >
                  <ArrowDown className="w-4 h-4" />
                  Load More Records
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {selectedInvoiceId && (
        <SalesInvoicePDF
          invoiceId={selectedInvoiceId}
          onClose={() => setSelectedInvoiceId(null)}
        />
      )}
      {!loading && activeTab === 'cash' && cashFlowData && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-2xl font-bold text-gray-800 font-[Outfit]">Cash Flow Analysis</h3>
            <Button
              type="button"
              onClick={() => {
                const headers = ['Date', 'Source', 'Reference', 'Customer', 'Mobile', 'Cash Amount'];
                const rows = cashFlowData.details.map((d: any) => [
                  new Date(d.date).toLocaleDateString(),
                  d.source,
                  d.reference,
                  d.customer,
                  d.mobile,
                  d.amount
                ]);
                exportToCSV(`cash-report-${startDate}-to-${endDate}.csv`, headers, rows);
              }}
              className="px-4 py-2 flex items-center"
            >
              <Download className="w-4 h-4 mr-2" />
              Export to CSV
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
            <div className="bg-gradient-to-br from-green-600 to-emerald-700 p-6 rounded-xl text-white shadow-lg relative overflow-hidden group">
              <div className="absolute top-0 right-0 p-3 opacity-20 group-hover:scale-110 transition-transform">
                <Banknote size={48} />
              </div>
              <p className="text-xs font-bold uppercase tracking-wider opacity-80 mb-1">Total Cash Inflow</p>
              <p className="text-3xl font-black">₹{cashFlowData.summary.totalCash.toLocaleString('en-IN')}</p>
            </div>
            
            <div className="bg-white border-2 border-blue-100 p-6 rounded-xl shadow-sm hover:shadow-md transition-shadow">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-blue-50 rounded-lg text-blue-600">
                  <ShoppingCart size={20} />
                </div>
                <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Direct Sales</p>
              </div>
              <p className="text-2xl font-bold text-gray-800">₹{cashFlowData.summary.salesCash.toLocaleString('en-IN')}</p>
              <p className="text-[10px] text-gray-400 mt-1">Collected at billing</p>
            </div>

            <div className="bg-white border-2 border-orange-100 p-6 rounded-xl shadow-sm hover:shadow-md transition-shadow">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-orange-50 rounded-lg text-orange-600">
                  <Timer size={20} />
                </div>
                <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Pending Rects</p>
              </div>
              <p className="text-2xl font-bold text-gray-800">₹{cashFlowData.summary.receiptCash.toLocaleString('en-IN')}</p>
              <p className="text-[10px] text-gray-400 mt-1">Old debt collections</p>
            </div>

            <div className="bg-white border-2 border-purple-100 p-6 rounded-xl shadow-sm hover:shadow-md transition-shadow">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-purple-50 rounded-lg text-purple-600">
                  <TrendingUp size={20} />
                </div>
                <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Order Advances</p>
              </div>
              <p className="text-2xl font-bold text-gray-800">₹{cashFlowData.summary.advanceCash.toLocaleString('en-IN')}</p>
              <p className="text-[10px] text-gray-400 mt-1">Future order booking</p>
            </div>
          </div>

          <div className="overflow-auto max-h-[600px] border border-gray-100 rounded-xl shadow-sm">
            <table className="w-full border-collapse">
              <thead className="sticky top-0 z-10 bg-gray-50 shadow-sm">
                <tr>
                  <th className="px-6 py-4 text-left text-[10px] font-black text-gray-500 uppercase tracking-widest">Date</th>
                  <th className="px-6 py-4 text-left text-[10px] font-black text-gray-500 uppercase tracking-widest">Research (Source)</th>
                  <th className="px-6 py-4 text-left text-[10px] font-black text-gray-500 uppercase tracking-widest">Reference</th>
                  <th className="px-6 py-4 text-left text-[10px] font-black text-gray-500 uppercase tracking-widest">Customer</th>
                  <th className="px-6 py-4 text-right text-[10px] font-black text-gray-500 uppercase tracking-widest">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {cashFlowData.details.map((item: any, idx: number) => (
                  <tr key={idx} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4 text-sm font-medium text-gray-600">
                      {new Date(item.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-tight ${
                        item.source === 'Sales Invoice' ? 'bg-blue-100 text-blue-700' :
                        item.source === 'Pending Payment' ? 'bg-orange-100 text-orange-700' :
                        'bg-purple-100 text-purple-700'
                      }`}>
                        {item.source}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm font-bold text-gray-800">{item.reference}</td>
                    <td className="px-6 py-4">
                      <p className="text-sm font-semibold text-gray-700">{item.customer}</p>
                      <p className="text-[10px] text-gray-400">{item.mobile}</p>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <span className="text-base font-black text-gray-900">₹{item.amount.toLocaleString('en-IN')}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!loading && activeTab === 'pending-delivery-analysis' && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-2xl font-bold text-gray-800 font-[Outfit]">Pending Delivery Analysis</h3>
            {pendingDeliveries.length > 0 && (
              <Button
                type="button"
                onClick={() => {
                  const headers = ['Invoice #', 'Date', 'Customer', 'Mobile', 'Barcode', 'Design', 'Quantity', 'Amount'];
                  const rows = pendingDeliveries.map((item: any) => [
                    item.invoice?.invoice_number,
                    new Date(item.invoice?.invoice_date).toLocaleDateString(),
                    item.invoice?.customer_name,
                    item.invoice?.customer_mobile,
                    item.barcode_id,
                    item.design_no,
                    item.quantity,
                    item.total_value
                  ]);
                  exportToCSV(`pending-deliveries-${startDate}-to-${endDate}.csv`, headers, rows);
                }}
                className="px-4 py-2 flex items-center"
              >
                <Download className="w-4 h-4 mr-2" />
                Export to CSV
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
            <div className="bg-gradient-to-br from-orange-500 to-red-600 p-6 rounded-xl text-white shadow-lg">
              <p className="text-sm opacity-90 uppercase tracking-wider font-bold">Total Undelivered Items</p>
              <p className="text-3xl font-black">{pendingDeliveries.length}</p>
            </div>
            <div className="bg-gradient-to-br from-blue-500 to-indigo-600 p-6 rounded-xl text-white shadow-lg">
              <p className="text-sm opacity-90 uppercase tracking-wider font-bold">Total Value</p>
              <p className="text-3xl font-black">₹{pendingDeliveries.reduce((sum: number, item: any) => sum + (Number(item.total_value) || 0), 0).toLocaleString('en-IN')}</p>
            </div>
            <div className="bg-gradient-to-br from-purple-500 to-pink-600 p-6 rounded-xl text-white shadow-lg">
              <p className="text-sm opacity-90 uppercase tracking-wider font-bold">Unique Invoices</p>
              <p className="text-3xl font-black">{new Set(pendingDeliveries.map((i: any) => i.invoice_id)).size}</p>
            </div>
          </div>

          <div className="overflow-auto max-h-[600px] border border-gray-100 rounded-xl shadow-sm">
            <table className="w-full border-collapse">
              <thead className="sticky top-0 z-10 bg-gray-50 shadow-sm">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Invoice #</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Date</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Customer</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Barcode</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Design</th>
                  <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Qty</th>
                  <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {pendingDeliveries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-gray-500">No pending deliveries found.</td>
                  </tr>
                ) : (
                  pendingDeliveries.map((item: any, idx: number) => (
                    <tr key={idx} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3 font-semibold text-gray-800">{item.invoice?.invoice_number}</td>
                      <td className="px-4 py-3 text-sm">
                        {item.invoice?.invoice_date ? new Date(item.invoice.invoice_date).toLocaleDateString() : '-'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-gray-900">{item.invoice?.customer_name}</div>
                        <div className="text-[10px] text-gray-500">{item.invoice?.customer_mobile}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">{item.barcode_id}</td>
                      <td className="px-4 py-3 font-bold text-gray-700">{item.design_no}</td>
                      <td className="px-4 py-3 text-center">{item.quantity}</td>
                      <td className="px-4 py-3 text-right font-bold text-blue-600">₹{parseFloat(item.total_value || 0).toLocaleString('en-IN')}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showAdvancePrint && selectedAdvanceId && (
        <AdvanceReceiptPrint
          advanceId={selectedAdvanceId}
          onClose={() => {
            setShowAdvancePrint(false);
            setSelectedAdvanceId(null);
          }}
        />
      )}

      {activeTab === 'advance-analysis' && advanceAnalysisData && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <div>
              <h3 className="text-2xl font-bold text-gray-800 font-[Outfit]">Advance Payment Analysis</h3>
              <p className="text-sm text-gray-500">Breakdown of all advances received for future orders</p>
            </div>
            <Button
              type="button"
              onClick={() => {
                const headers = ['Date', 'Order #', 'Customer', 'Mobile', 'Amount', 'Payment Mode', 'Reference'];
                const rows = advanceAnalysisData.details.map((d: any) => [
                  new Date(d.date).toLocaleDateString(),
                  d.order_number,
                  d.customer_name,
                  d.customer_mobile,
                  d.amount,
                  d.payment_mode,
                  d.reference_number
                ]);
                exportToCSV(`advance-analysis-${startDate}-to-${endDate}.csv`, headers, rows);
              }}
              className="px-4 py-2 flex items-center"
            >
              <Download className="w-4 h-4 mr-2" />
              Export to CSV
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
            <div className="bg-gradient-to-br from-indigo-600 to-purple-700 p-6 rounded-xl text-white shadow-lg relative overflow-hidden group">
              <div className="absolute top-0 right-0 p-3 opacity-20 group-hover:scale-110 transition-transform">
                <DollarSign size={48} />
              </div>
              <p className="text-xs font-bold uppercase tracking-wider opacity-80 mb-1">Total Advances</p>
              <p className="text-3xl font-black">₹{advanceAnalysisData.summary.total.toLocaleString('en-IN')}</p>
              <p className="text-[10px] mt-1 opacity-70">{advanceAnalysisData.summary.count} receipts recorded</p>
            </div>
            
            <div className="bg-white border-2 border-green-100 p-6 rounded-xl shadow-sm">
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Cash Collection</p>
              <p className="text-2xl font-bold text-gray-800">₹{advanceAnalysisData.summary.cash.toLocaleString('en-IN')}</p>
            </div>

            <div className="bg-white border-2 border-blue-100 p-6 rounded-xl shadow-sm">
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">UPI / Digital</p>
              <p className="text-2xl font-bold text-gray-800">₹{advanceAnalysisData.summary.upi.toLocaleString('en-IN')}</p>
            </div>

            <div className="bg-white border-2 border-orange-100 p-6 rounded-xl shadow-sm">
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Card / Bank</p>
              <p className="text-2xl font-bold text-gray-800">₹{(advanceAnalysisData.summary.card + advanceAnalysisData.summary.bank).toLocaleString('en-IN')}</p>
            </div>
          </div>

          <div className="mb-6 flex gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
              <Input
                placeholder="Search by customer, order #, or mobile..."
                className="pl-10"
                value={columnFilters.adv_search || ''}
                onChange={(e) => handleColumnFilterChange('adv_search', e.target.value)}
              />
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="overflow-auto max-h-[600px]">
              <table className="w-full border-collapse">
                <thead className="sticky top-0 z-10 bg-gray-50 shadow-sm">
                  <tr>
                    <th className="px-6 py-4 text-left text-xs font-black text-gray-500 uppercase tracking-widest">Date</th>
                    <th className="px-6 py-4 text-left text-xs font-black text-gray-500 uppercase tracking-widest">Customer / Order</th>
                    <th className="px-6 py-4 text-left text-xs font-black text-gray-500 uppercase tracking-widest">Mode / Ref</th>
                    <th className="px-6 py-4 text-right text-xs font-black text-gray-500 uppercase tracking-widest">Amount</th>
                    <th className="px-6 py-4 text-center text-xs font-black text-gray-500 uppercase tracking-widest">Print</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredAdvanceAnalysisData.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-8 text-center text-gray-500">No matching advance records found.</td>
                    </tr>
                  ) : (
                    filteredAdvanceAnalysisData.map((item: any, idx: number) => (
                    <tr key={idx} className="hover:bg-gray-50 transition-colors">
                      <td className="px-6 py-4 text-sm font-medium text-gray-600">
                        {new Date(item.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </td>
                      <td className="px-6 py-4">
                        <div className="font-bold text-gray-800">{item.customer_name}</div>
                        <div className="text-[10px] text-gray-500 font-mono">{item.order_number}</div>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          item.payment_mode === 'Cash' ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'
                        }`}>
                          {item.payment_mode}
                        </span>
                        {item.reference_number && (
                          <div className="text-[9px] text-gray-400 mt-0.5 font-mono">{item.reference_number}</div>
                        )}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <span className="text-base font-black text-gray-900">₹{item.amount.toLocaleString('en-IN')}</span>
                      </td>
                        <td className="px-6 py-4 text-center">
                          <button
                            onClick={() => {
                              setSelectedAdvanceId(item.id);
                              setShowAdvancePrint(true);
                            }}
                            className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                            title="Print Advance Receipt"
                          >
                            <Printer className="w-5 h-5 mx-auto" />
                          </button>
                        </td>
                      </tr>
                    )))
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'loyalty-points' && loyaltyAnalysisData && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <div>
              <h3 className="text-2xl font-bold text-gray-800 font-[Outfit]">Loyalty Points Analysis</h3>
              <p className="text-sm text-gray-500">Historical ledger of all loyalty points earned and redeemed</p>
            </div>
            <Button
              type="button"
              onClick={() => {
                const headers = ['Date', 'Customer Name', 'Mobile', 'Type', 'Points', 'Reference / Invoice #', 'Notes'];
                const rows = loyaltyAnalysisData.details.map((d: any) => [
                  new Date(d.created_at).toLocaleDateString(),
                  d.customer_name,
                  d.customer_mobile,
                  d.type,
                  d.points,
                  d.reference_id || '-',
                  d.notes || '-'
                ]);
                exportToCSV(`loyalty-points-${startDate}-to-${endDate}.csv`, headers, rows);
              }}
              className="px-4 py-2 flex items-center"
            >
              <Download className="w-4 h-4 mr-2" />
              Export to CSV
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
            <div className="bg-white border-2 border-green-100 p-6 rounded-xl shadow-sm">
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Total Earned</p>
              <p className="text-2xl font-bold text-gray-800">{loyaltyAnalysisData.summary.total_earned.toLocaleString('en-IN')}</p>
            </div>
            <div className="bg-white border-2 border-red-100 p-6 rounded-xl shadow-sm">
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Total Redeemed</p>
              <p className="text-2xl font-bold text-gray-800">{loyaltyAnalysisData.summary.total_redeemed.toLocaleString('en-IN')}</p>
            </div>
            <div className="bg-white border-2 border-blue-100 p-6 rounded-xl shadow-sm">
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Total Transactions</p>
              <p className="text-2xl font-bold text-gray-800">{loyaltyAnalysisData.summary.count.toLocaleString('en-IN')}</p>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="overflow-auto max-h-[600px]">
              <table className="w-full border-collapse">
                <thead className="sticky top-0 z-10 bg-gray-50 shadow-sm">
                  <tr>
                    <th className="px-6 py-4 text-left text-xs font-black text-gray-500 uppercase tracking-widest">Date</th>
                    <th className="px-6 py-4 text-left text-xs font-black text-gray-500 uppercase tracking-widest">Customer</th>
                    <th className="px-6 py-4 text-left text-xs font-black text-gray-500 uppercase tracking-widest">Type</th>
                    <th className="px-6 py-4 text-right text-xs font-black text-gray-500 uppercase tracking-widest">Points</th>
                    <th className="px-6 py-4 text-left text-xs font-black text-gray-500 uppercase tracking-widest">Reference / Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loyaltyAnalysisData.details.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-8 text-center text-gray-500">No loyalty transactions found.</td>
                    </tr>
                  ) : (
                    loyaltyAnalysisData.details.map((item: any, idx: number) => (
                    <tr key={idx} className="hover:bg-gray-50 transition-colors">
                      <td className="px-6 py-4 text-sm font-medium text-gray-600">
                        {new Date(item.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </td>
                      <td className="px-6 py-4">
                        <div className="font-bold text-gray-800">{item.customer_name}</div>
                        <div className="text-[10px] text-gray-500 font-mono">{item.customer_mobile}</div>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          item.points > 0 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                        }`}>
                          {item.type}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <span className={`text-base font-black ${item.points > 0 ? 'text-green-600' : 'text-red-600'}`}>
                          {item.points > 0 ? '+' : ''}{item.points.toLocaleString('en-IN')}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <div className="text-sm text-gray-800">{item.reference_id || '-'}</div>
                        <div className="text-[10px] text-gray-500">{item.notes}</div>
                      </td>
                    </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'approval-analysis' && approvalAnalysisData && (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
          <div className="flex justify-between items-center bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
            <div>
              <h2 className="text-2xl font-black text-gray-900 tracking-tight">Approval Analysis</h2>
              <p className="text-sm text-gray-500 font-medium mt-1 uppercase tracking-wider">
                Showing all items currently with customers on approval basis
              </p>
            </div>
            <Button
              onClick={() => exportToCSV(
                `approval_analysis_${startDate}_to_${endDate}.csv`,
                ['Date', 'Customer', 'Mobile', 'Invoice #', 'Design No', 'Description', 'Qty', 'Item Value', 'Invoice Pending', 'Status'],
                approvalAnalysisData.details.flatMap((group: any) => 
                  group.items.map((item: any) => [
                    new Date(group.invoice_date).toLocaleDateString(),
                    group.customer_name,
                    group.customer_mobile,
                    group.invoice_number,
                    item.design_no,
                    item.product_description,
                    item.quantity,
                    item.total_value,
                    group.amount_pending,
                    group.payment_status
                  ])
                )
              )}
              className="bg-green-600 hover:bg-green-700 text-white font-bold py-2.5 px-6 rounded-xl shadow-lg shadow-green-100 transition-all active:scale-95 flex items-center gap-2"
            >
              <Download className="w-5 h-5" />
              Export to CSV
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white border-2 border-emerald-100 p-6 rounded-2xl shadow-sm transition-all hover:border-emerald-200">
              <div className="flex items-center gap-4 mb-3">
                <div className="p-3 bg-emerald-50 rounded-xl">
                  <Package className="w-6 h-6 text-emerald-600" />
                </div>
                <p className="text-sm font-bold text-gray-500 uppercase tracking-widest leading-none">Total Items</p>
              </div>
              <p className="text-3xl font-black text-gray-900 leading-none tracking-tight">
                {approvalAnalysisData.summary.totalItems}
              </p>
            </div>

            <div className="bg-white border-2 border-amber-100 p-6 rounded-2xl shadow-sm transition-all hover:border-amber-200">
              <div className="flex items-center gap-4 mb-3">
                <div className="p-3 bg-amber-50 rounded-xl">
                  <DollarSign className="w-6 h-6 text-amber-600" />
                </div>
                <p className="text-sm font-bold text-gray-500 uppercase tracking-widest leading-none">Total Approval Value</p>
              </div>
              <p className="text-3xl font-black text-gray-900 leading-none tracking-tight">
                ₹{approvalAnalysisData.summary.totalValue.toLocaleString('en-IN')}
              </p>
            </div>

            <div className="bg-white border-2 border-sky-100 p-6 rounded-2xl shadow-sm transition-all hover:border-sky-200">
              <div className="flex items-center gap-4 mb-3">
                <div className="p-3 bg-sky-50 rounded-xl">
                  <UserCheck className="w-6 h-6 text-sky-600" />
                </div>
                <p className="text-sm font-bold text-gray-500 uppercase tracking-widest leading-none">Unique Customers</p>
              </div>
              <p className="text-3xl font-black text-gray-900 leading-none tracking-tight">
                {new Set(approvalAnalysisData.details.map((d: any) => d.customer_mobile)).size}
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="overflow-auto max-h-[600px]">
              <table className="w-full border-collapse">
                <thead className="sticky top-0 z-10 bg-gray-50 shadow-sm">
                  <tr className="border-b border-gray-100">
                    <th className="px-6 py-5 text-left text-[11px] font-black text-gray-400 uppercase tracking-[0.15em]">Date & Inv #</th>
                    <th className="px-6 py-5 text-left text-[11px] font-black text-gray-400 uppercase tracking-[0.15em]">Customer Details</th>
                    <th className="px-6 py-5 text-left text-[11px] font-black text-gray-400 uppercase tracking-[0.15em]">Item Breakdown</th>
                    <th className="px-6 py-5 text-right text-[11px] font-black text-gray-400 uppercase tracking-[0.15em]">Item Value</th>
                    <th className="px-6 py-5 text-right text-[11px] font-black text-gray-400 uppercase tracking-[0.15em]">Invoice Pending</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {approvalAnalysisData.details.map((group: any, idx: number) => (
                    <tr key={idx} className="hover:bg-gray-50/50 transition-colors group">
                      <td className="px-6 py-6 vertical-top align-top">
                        <div className="font-bold text-gray-900 text-sm">
                          {new Date(group.invoice_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                        </div>
                        <div className="text-[10px] font-black text-sky-600 uppercase tracking-widest mt-0.5">
                          #{group.invoice_number}
                        </div>
                      </td>
                      <td className="px-6 py-6 vertical-top align-top">
                        <div className="font-bold text-gray-800">{group.customer_name || 'Walking Customer'}</div>
                        <div className="text-xs text-gray-500 font-mono tracking-tighter">{group.customer_mobile}</div>
                      </td>
                      <td className="px-6 py-6 vertical-top align-top">
                        {group.items.map((item: any, i: number) => (
                          <div key={i} className={i > 0 ? 'mt-3 pt-3 border-t border-gray-50' : ''}>
                            <div className="flex items-center gap-2">
                              <span className="font-black text-gray-900 text-sm tracking-tight">{item.design_no}</span>
                              <span className="px-1.5 py-0.5 bg-gray-100 text-[10px] font-bold text-gray-600 rounded">x{item.quantity}</span>
                            </div>
                            <div className="text-[11px] text-gray-500 mt-0.5 line-clamp-1">{item.product_description}</div>
                          </div>
                        ))}
                      </td>
                      <td className="px-6 py-6 text-right vertical-top align-top">
                        {group.items.map((item: any, i: number) => (
                          <div key={i} className={`font-black text-gray-900 ${i > 0 ? 'mt-5' : ''}`}>
                            ₹{parseFloat(item.total_value).toLocaleString('en-IN')}
                          </div>
                        ))}
                      </td>
                      <td className="px-6 py-6 text-right vertical-top align-top">
                        <div className="font-black text-rose-600">₹{parseFloat(group.amount_pending).toLocaleString('en-IN')}</div>
                        <div className={`text-[9px] font-bold uppercase tracking-widest mt-0.5 ${
                          group.payment_status === 'partial' ? 'text-orange-500' : 'text-gray-400'
                        }`}>
                          {group.payment_status}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {approvalAnalysisData.details.length === 0 && (
                <div className="p-20 text-center">
                  <div className="w-20 h-20 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-4">
                    <CheckCircle className="w-10 h-10 text-gray-300" />
                  </div>
                  <h3 className="text-lg font-bold text-gray-900">No Pending Approvals</h3>
                  <p className="text-gray-500 text-sm mt-1">All approval items have been settled.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}


      {activeTab === 'vendor-analysis' && (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
          <div className="flex justify-between items-center bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
            <div>
              <h2 className="text-2xl font-black text-gray-900 tracking-tight">Vendor Analysis</h2>
            </div>
            <Button
              onClick={() => exportToCSV(
                `vendor_analysis_${startDate}_to_${endDate}.csv`,
                [
                  'Vendor Name', 'Opening Qty', 'Received Qty', 'Return Qty', 'Net Purchase', 'Sold Qty', 'Returns Qty', 'Net Sales', 'Closing Qty',
                  ...(permissions.can_view_cost ? ['Total Cost', 'Item Cost'] : [])
                ],
                vendorAnalysis.map((v: any) => {
                  const row = [
                    v.vendor_name, v.opening_qty, v.received_qty, v.purchase_return_qty, v.net_purchase_qty,
                    v.sold_qty, v.sales_return_qty, v.net_sales_qty, v.closing_qty
                  ];
                  if (permissions.can_view_cost) {
                    row.push(v.total_cost);
                    row.push(v.unit_cost);
                  }
                  return row;
                })
              )}
              className="bg-green-600 hover:bg-green-700 text-white font-bold py-2.5 px-6 rounded-xl shadow-lg shadow-green-100 transition-all active:scale-95 flex items-center gap-2"
            >
              <Download className="w-5 h-5" />
              Export to CSV
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white border-2 border-gray-100 p-5 rounded-2xl shadow-sm transition-all hover:border-gray-200">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-gray-50 rounded-lg">
                  <Archive className="w-5 h-5 text-gray-600" />
                </div>
                <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest leading-none">Opening Stock</p>
              </div>
              <p className="text-2xl font-black text-gray-900 leading-none tracking-tight">
                {vendorAnalysis.reduce((sum: number, v: any) => sum + v.opening_qty, 0).toLocaleString('en-IN')}
              </p>
            </div>

            <div className="bg-white border-2 border-emerald-100 p-5 rounded-2xl shadow-sm transition-all hover:border-emerald-200">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-emerald-50 rounded-lg">
                  <ArrowDown className="w-5 h-5 text-emerald-600" />
                </div>
                <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest leading-none">Received (Period)</p>
              </div>
              <p className="text-2xl font-black text-gray-900 leading-none tracking-tight">
                {vendorAnalysis.reduce((sum: number, v: any) => sum + v.received_qty, 0).toLocaleString('en-IN')}
              </p>
            </div>

            <div className="bg-white border-2 border-blue-100 p-5 rounded-2xl shadow-sm transition-all hover:border-blue-200">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-blue-50 rounded-lg">
                  <ArrowUp className="w-5 h-5 text-blue-600" />
                </div>
                <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest leading-none">Sold (Period)</p>
              </div>
              <p className="text-2xl font-black text-gray-900 leading-none tracking-tight">
                {vendorAnalysis.reduce((sum: number, v: any) => sum + v.sold_qty, 0).toLocaleString('en-IN')}
              </p>
            </div>

            <div className="bg-white border-2 border-amber-100 p-5 rounded-2xl shadow-sm transition-all hover:border-amber-200">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-amber-50 rounded-lg">
                  <Package className="w-5 h-5 text-amber-600" />
                </div>
                <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest leading-none">Closing Stock</p>
              </div>
              <p className="text-2xl font-black text-gray-900 leading-none tracking-tight">
                {vendorAnalysis.reduce((sum: number, v: any) => sum + v.closing_qty, 0).toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="overflow-auto max-h-[600px]">
              <table className="w-full border-collapse">
                <thead className="sticky top-0 z-10 bg-gray-50 shadow-sm">
                  <tr>
                    {selectedVendor ? (
                      <>
                        <th className="px-6 py-4 text-left text-[10px] font-black text-gray-400 uppercase tracking-[0.1em]">
                          <span>Design</span>
                          <TableSearchInput placeholder="Design" value={columnFilters['vdsg'] || ''} onChange={(val) => handleColumnFilterChange('vdsg', val)} />
                        </th>
                        <th className="px-6 py-4 text-center text-[10px] font-black text-gray-400 uppercase tracking-[0.1em]">
                          <span>Color</span>
                          <TableSearchInput placeholder="Color" value={columnFilters['vcol'] || ''} onChange={(val) => handleColumnFilterChange('vcol', val)} />
                        </th>
                        <th className="px-4 py-4 text-left text-[10px] font-black text-gray-400 uppercase tracking-[0.1em]">
                          <span>Size</span>
                          <TableSearchInput placeholder="Size" value={columnFilters['vsz'] || ''} onChange={(val) => handleColumnFilterChange('vsz', val)} />
                        </th>
                      </>
                    ) : (
                      <>
                        <th className="px-6 py-4 text-left text-[10px] font-black text-gray-400 uppercase tracking-[0.1em]">
                          <span>Vendor</span>
                          <TableSearchInput placeholder="Vendor" value={columnFilters['vname'] || ''} onChange={(val) => handleColumnFilterChange('vname', val)} />
                        </th>
                        <th className="px-6 py-4 text-left text-[10px] font-black text-gray-400 uppercase tracking-[0.1em]">Code</th>
                      </>
                    )}
                    
                        <th 
                          onClick={() => handleSort('opening_qty')}
                          className="px-4 py-4 text-center text-[10px] font-black text-gray-400 uppercase tracking-[0.1em] cursor-pointer hover:bg-gray-100/50 transition-colors group"
                        >
                          <div className="flex items-center justify-center">
                            <span>Opening Qty</span>
                            <SortIcon field="opening_qty" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th 
                          onClick={() => handleSort('received_qty')}
                          className="px-4 py-4 text-center text-[10px] font-black text-emerald-600 uppercase tracking-[0.1em] cursor-pointer hover:bg-emerald-50/50 transition-colors group"
                        >
                          <div className="flex items-center justify-center">
                            <span>Received Qty</span>
                            <SortIcon field="received_qty" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th 
                          onClick={() => handleSort('purchase_return_qty')}
                          className="px-4 py-4 text-center text-[10px] font-black text-rose-500 uppercase tracking-[0.1em] cursor-pointer hover:bg-rose-50/50 transition-colors group"
                        >
                          <div className="flex items-center justify-center">
                            <span>Return Qty</span>
                            <SortIcon field="purchase_return_qty" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th 
                          onClick={() => handleSort('net_purchase_qty')}
                          className="px-4 py-4 text-center text-[10px] font-black text-emerald-700 uppercase tracking-[0.1em] cursor-pointer hover:bg-emerald-100/30 transition-colors group"
                        >
                          <div className="flex items-center justify-center">
                            <span>Net Purchase</span>
                            <SortIcon field="net_purchase_qty" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th 
                          onClick={() => handleSort('sold_qty')}
                          className="px-4 py-4 text-center text-[10px] font-black text-blue-600 uppercase tracking-[0.1em] cursor-pointer hover:bg-blue-50/50 transition-colors group"
                        >
                          <div className="flex items-center justify-center">
                            <span>Sold Qty</span>
                            <SortIcon field="sold_qty" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th 
                          onClick={() => handleSort('sales_return_qty')}
                          className="px-4 py-4 text-center text-[10px] font-black text-gray-500 uppercase tracking-[0.1em] cursor-pointer hover:bg-gray-100/50 transition-colors group"
                        >
                          <div className="flex items-center justify-center">
                            <span>Returns Qty</span>
                            <SortIcon field="sales_return_qty" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th 
                          onClick={() => handleSort('net_sales_qty')}
                          className="px-4 py-4 text-center text-[10px] font-black text-blue-800 uppercase tracking-[0.1em] cursor-pointer hover:bg-blue-100/30 transition-colors group"
                        >
                          <div className="flex items-center justify-center">
                            <span>Net Sales</span>
                            <SortIcon field="net_sales_qty" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th 
                          onClick={() => handleSort('closing_qty')}
                          className="px-4 py-4 text-center text-[10px] font-black text-amber-600 uppercase tracking-[0.1em] cursor-pointer hover:bg-amber-50/50 transition-colors group"
                        >
                          <div className="flex items-center justify-center">
                            <span>Closing Qty</span>
                            <SortIcon field="closing_qty" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                    
                    {permissions.can_view_cost && (
                      <>
                        <th className="px-4 py-4 text-right text-[10px] font-black text-gray-400 uppercase tracking-[0.1em]">Total Cost</th>
                        <th className="px-4 py-4 text-right text-[10px] font-black text-gray-400 uppercase tracking-[0.1em]">Item Cost</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredVendorAnalysis.length > 0 ? (
                    filteredVendorAnalysis.map((v: any, idx: number) => {
                      return (
                        <tr key={idx} className="hover:bg-gray-50/50 transition-colors group">
                          {selectedVendor ? (
                            <>
                               <td className="px-6 py-4">
                                <button 
                                  onClick={() => setDrillingDesign({ design_no: v.design_no })}
                                  className="text-left group/design"
                                >
                                  <div className="font-extrabold text-blue-600 text-sm group-hover/design:text-blue-800 transition-colors border-b border-blue-200 border-dashed hover:border-blue-400">
                                    {v.design_no}
                                  </div>
                                  <div className="text-[9px] text-gray-400 font-mono tracking-tighter truncate max-w-[80px]">VIEW LEDGER</div>
                                </button>
                              </td>
                              <td className="px-4 py-4">
                                <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold border border-blue-100 uppercase">
                                  {v.color_name || 'N/A'}
                                </span>
                              </td>
                              <td className="px-4 py-4">
                                <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-bold border border-amber-100 uppercase">
                                  {v.size_name || 'N/A'}
                                </span>
                              </td>
                            </>
                          ) : (
                            <td className="px-6 py-4">
                              <button 
                                onClick={() => setDrillingVendor({ id: v.vendor_id, name: v.vendor_name })}
                                className="text-left group/btn"
                              >
                                <div className="font-bold text-gray-900 text-sm group-hover:text-blue-600 transition-colors flex items-center gap-2">
                                  {v.vendor_name}
                                  <Search className="w-3 h-3 opacity-0 group-hover/btn:opacity-100 transition-opacity text-blue-500" />
                                </div>
                                <div className="text-[9px] text-gray-400 font-mono">{v.vendor_id?.split('-')[0]}</div>
                              </button>
                            </td>
                          )}

                              <td className="px-4 py-4 text-center text-sm font-medium text-gray-500">
                                {(v.opening_qty || 0).toLocaleString('en-IN')}
                              </td>
                              <td className="px-4 py-4 text-center text-sm font-bold text-emerald-600">
                                {(v.received_qty || 0) > 0 && '+'}{(v.received_qty || 0).toLocaleString('en-IN')}
                              </td>
                              <td className="px-4 py-4 text-center text-sm font-bold text-rose-500">
                                {(v.purchase_return_qty || 0) > 0 && '-'}{(v.purchase_return_qty || 0).toLocaleString('en-IN')}
                              </td>
                              <td className="px-4 py-4 text-center text-sm font-black text-emerald-700 bg-emerald-50/20">
                                {(v.net_purchase_qty || 0).toLocaleString('en-IN')}
                              </td>
                              <td className="px-4 py-4 text-center text-sm font-bold text-blue-600">
                                {(v.sold_qty || 0) > 0 && '-'}{(v.sold_qty || 0).toLocaleString('en-IN')}
                              </td>
                              <td className="px-4 py-4 text-center text-sm font-bold text-gray-400">
                                {(v.sales_return_qty || 0) > 0 && '+'}{(v.sales_return_qty || 0).toLocaleString('en-IN')}
                              </td>
                              <td className="px-4 py-4 text-center text-sm font-black text-blue-800 bg-blue-50/20">
                                {(v.net_sales_qty || 0).toLocaleString('en-IN')}
                              </td>
                              <td className="px-4 py-4 text-center text-sm font-black text-amber-600">
                                {(v.closing_qty || 0).toLocaleString('en-IN')}
                              </td>
                              {permissions.can_view_cost && (
                                <>
                                  <td className="px-4 py-4 text-right font-black text-gray-900 text-sm">
                                    ₹{Math.round(v.total_cost || 0).toLocaleString('en-IN')}
                                  </td>
                                  <td className="px-4 py-4 text-right font-bold text-gray-500 text-xs text-[9px]">
                                    ₹{(v.unit_cost || 0).toLocaleString('en-IN')}
                                  </td>
                                </>
                              )}
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={8} className="px-6 py-20 text-center">
                        <div className="flex flex-col items-center gap-2">
                          <Archive className="w-12 h-12 text-gray-200" />
                          <p className="text-gray-400 font-medium tracking-wide">No vendor data found for the selected range.</p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Drill-down Modal for Item Wise Analysis */}
          {drillingVendor && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-300">
              <div className="bg-white w-full max-w-[95vw] max-h-[95vh] rounded-[2rem] shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 slide-in-from-bottom-8 duration-500 border-4 border-white">
                <div className="px-10 py-8 border-b border-gray-100 flex justify-between items-center bg-white">
                  <div>
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 bg-blue-600 rounded-xl shadow-lg shadow-blue-100">
                        <Archive className="w-6 h-6 text-white" />
                      </div>
                      <div>
                        <h3 className="text-xl font-black text-gray-900 tracking-tight leading-none uppercase">Item Analysis</h3>
                        <p className="text-xs font-bold text-blue-600 mt-1 uppercase tracking-widest">{drillingVendor.name}</p>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <Button
                      onClick={() => exportToCSV(
                        `item_analysis_${drillingVendor.name}_${startDate}_to_${endDate}.csv`,
                        [
                          'Design', 'Color', 'Size', 'Opening Qty', 'Received Qty', 'Return Qty', 'Net Purchase', 'Sold Qty', 'Returns Qty', 'Net Sales', 'Closing Qty',
                          ...(permissions.can_view_cost ? ['Total Cost', 'Item Cost'] : [])
                        ],
                        vendorItemAnalysis.map((item: any) => {
                          const row = [
                            item.design_no, item.color_name, item.size_name, item.opening_qty, item.received_qty, 
                            item.purchase_return_qty, item.net_purchase_qty, item.sold_qty, item.sales_return_qty, 
                            item.net_sales_qty, item.closing_qty
                          ];
                          if (permissions.can_view_cost) {
                            row.push(item.total_cost);
                            row.push(item.unit_cost);
                          }
                          return row;
                        })
                      )}
                      className="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded-xl shadow-lg shadow-green-100 transition-all active:scale-95 flex items-center gap-2 h-10"
                    >
                      <Download className="w-4 h-4" />
                      <span className="text-xs uppercase tracking-wider">Export CSV</span>
                    </Button>
                    <button 
                      onClick={() => setDrillingVendor(null)}
                      className="p-3 hover:bg-rose-50 rounded-full transition-all text-gray-400 hover:text-rose-600 hover:rotate-90 duration-300"
                    >
                      <PackageX className="w-7 h-7" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-auto p-10 bg-gray-50/50">
                  {isLoadingVendorItems ? (
                    <div className="flex flex-col items-center justify-center h-64 gap-3">
                      <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
                      <p className="text-sm font-bold text-gray-400 uppercase tracking-widest">Analyzing items...</p>
                    </div>
                  ) : (
                    <div className="mt-2 overflow-auto max-h-[70vh] border-2 border-white rounded-[2rem] shadow-xl bg-white">
                      <table className="w-full border-collapse">
                        <thead className="sticky top-0 z-10 bg-gray-100/95 backdrop-blur-sm shadow-sm">
                          <tr>
                             <th className="px-6 py-4 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Design</th>
                            <th className="px-4 py-4 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Color</th>
                            <th className="px-4 py-4 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Size</th>
                            <th className="px-4 py-4 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Opening Qty</th>
                            <th className="px-4 py-4 text-center text-[10px] font-black text-emerald-600 uppercase tracking-widest">Received Qty</th>
                            <th className="px-4 py-4 text-center text-[10px] font-black text-rose-500 uppercase tracking-widest">Return Qty</th>
                            <th className="px-4 py-4 text-center text-[10px] font-black text-emerald-700 uppercase tracking-widest">Net Purchase</th>
                            <th className="px-4 py-4 text-center text-[10px] font-black text-blue-600 uppercase tracking-widest">Sold Qty</th>
                            <th className="px-4 py-4 text-center text-[10px] font-black text-gray-500 uppercase tracking-widest">Returns Qty</th>
                            <th className="px-4 py-4 text-center text-[10px] font-black text-blue-800 uppercase tracking-widest">Net Sales</th>
                            <th className="px-4 py-4 text-center text-[10px] font-black text-amber-600 uppercase tracking-widest">Closing Qty</th>
                            {permissions.can_view_cost && (
                              <th className="px-4 py-4 text-right text-[10px] font-black text-gray-400 uppercase tracking-widest">Total Cost</th>
                            )}
                            {permissions.can_view_cost && (
                              <th className="px-4 py-4 text-right text-[10px] font-black text-gray-400 uppercase tracking-widest">Item Cost</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {vendorItemAnalysis.map((item: any, idx: number) => (
                            <tr key={idx} className="hover:bg-blue-50/30 transition-colors">
                               <td className="px-6 py-4">
                                <button 
                                  onClick={() => setDrillingDesign({ design_no: item.design_no })}
                                  className="text-left group/design"
                                >
                                  <div className="font-extrabold text-blue-600 text-sm group-hover/design:text-blue-800 transition-colors border-b border-blue-200 border-dashed hover:border-blue-400">
                                    {item.design_no}
                                  </div>
                                </button>
                              </td>
                              <td className="px-4 py-4 text-center">
                                <div className="text-gray-600 text-xs font-semibold uppercase">{item.color_name || 'N/A'}</div>
                              </td>
                              <td className="px-4 py-4 text-center">
                                <div className="text-blue-600 text-xs font-bold">{item.size_name || 'N/A'}</div>
                              </td>
                               <td className="px-4 py-4 text-center font-medium text-gray-400 text-sm">
                                {(item.opening_qty || 0).toLocaleString('en-IN')}
                              </td>
                              <td className="px-4 py-4 text-center font-bold text-emerald-600 text-sm">
                                {(item.received_qty || 0) > 0 && '+'}{(item.received_qty || 0).toLocaleString('en-IN')}
                              </td>
                              <td className="px-4 py-4 text-center font-bold text-rose-500 text-sm">
                                {(item.purchase_return_qty || 0) > 0 && '-'}{(item.purchase_return_qty || 0).toLocaleString('en-IN')}
                              </td>
                              <td className="px-4 py-4 text-center font-black text-emerald-700 text-sm bg-emerald-50/20">
                                {(item.net_purchase_qty || 0).toLocaleString('en-IN')}
                              </td>
                              <td className="px-4 py-4 text-center font-bold text-blue-600 text-sm">
                                {(item.sold_qty || 0) > 0 && '-'}{(item.sold_qty || 0).toLocaleString('en-IN')}
                              </td>
                              <td className="px-4 py-4 text-center font-bold text-gray-400 text-sm">
                                {(item.sales_return_qty || 0) > 0 && '+'}{(item.sales_return_qty || 0).toLocaleString('en-IN')}
                              </td>
                              <td className="px-4 py-4 text-center font-black text-blue-800 text-sm bg-blue-50/20">
                                {(item.net_sales_qty || 0).toLocaleString('en-IN')}
                              </td>
                              <td className="px-4 py-4 text-center font-black text-amber-600 text-sm bg-amber-50/30">
                                {(item.closing_qty || 0).toLocaleString('en-IN')}
                              </td>
                              {permissions.can_view_cost && (
                                <td className="px-4 py-4 text-right font-black text-gray-900 text-sm">
                                  ₹{Math.round(item.total_cost || 0).toLocaleString('en-IN')}
                                </td>
                              )}
                              {permissions.can_view_cost && (
                                <td className="px-4 py-4 text-right font-bold text-gray-500 text-xs">
                                  ₹{(item.unit_cost || 0).toLocaleString('en-IN')}
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="px-8 py-6 bg-gray-50 border-t border-gray-100 flex justify-between items-center font-bold text-xs uppercase tracking-widest text-gray-500">
                  <div>Showing {vendorItemAnalysis.length} items</div>
                  <div className="flex gap-6">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 bg-emerald-500 rounded-full" />
                      Total Stock: {vendorItemAnalysis.reduce((s: number, i: any) => s + i.closing_qty, 0)}
                    </div>
                    {permissions.can_view_cost && (
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 bg-amber-500 rounded-full" />
                        Total Inventory Cost: ₹{Math.round(vendorItemAnalysis.reduce((s: number, i: any) => s + (i.total_cost || 0), 0)).toLocaleString('en-IN')}
                      </div>
                    )}
                    {permissions.can_view_cost && (
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 bg-blue-500 rounded-full" />
                        Total Sales (at Cost): ₹{Math.round(vendorItemAnalysis.reduce((s: number, i: any) => s + (i.net_sales_qty * i.unit_cost), 0)).toLocaleString('en-IN')}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {drillingDesign && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-300">
          <div className="bg-white w-full max-w-6xl max-h-[90vh] rounded-[2.5rem] shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 slide-in-from-bottom-12 duration-500 border-4 border-white">
            
            {/* Modal Header */}
            <div className="px-10 py-6 border-b border-gray-100 flex justify-between items-center bg-white">
              <div className="flex items-center gap-5">
                <div className="p-3 bg-blue-600 rounded-2xl shadow-lg shadow-blue-100">
                  <Package className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-gray-900 tracking-tight leading-none uppercase">Item Analysis & Ledger</h3>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-sm font-bold text-blue-600 uppercase tracking-widest">{drillingDesign.design_no}</span>
                    <span className="text-gray-300">|</span>
                    <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-none">Inventory Visualizer</span>
                  </div>
                </div>
              </div>
              <button 
                onClick={() => setDrillingDesign(null)}
                className="p-3 hover:bg-rose-50 rounded-full transition-all text-gray-400 hover:text-rose-600 hover:rotate-90 duration-300"
              >
                <X className="w-7 h-7" />
              </button>
            </div>

            <div className="flex-1 overflow-auto bg-gray-50/50">
              {isLoadingDesignAnalysis ? (
                <div className="flex flex-col items-center justify-center h-full gap-4">
                  <div className="relative">
                    <div className="w-16 h-16 border-4 border-blue-50 rounded-full" />
                    <div className="absolute top-0 left-0 w-16 h-16 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
                  </div>
                  <p className="text-xs font-black text-blue-400 uppercase tracking-widest animate-pulse">Synchronizing visual data...</p>
                </div>
              ) : (
                <div className="p-8 space-y-8">
                  
                  {/* Visual Card Section (Inventory Style) */}
                  <div className="bg-white rounded-[2rem] p-6 shadow-xl shadow-gray-200/50 border border-gray-100">
                    <div className="flex flex-col md:flex-row gap-8">
                      {/* Left: Image Section */}
                      <div className="w-full md:w-64 h-64 bg-gray-50 rounded-3xl overflow-hidden border border-gray-100 flex-shrink-0 relative group">
                        {(() => {
                          // Find any barcode that has photos
                          const itemWithPhotos = designAnalysisData.find((i:any) => i.photos && i.photos.length > 0);
                          const photos = itemWithPhotos?.photos || [];
                          const mainPhoto = photos[0];

                          if (mainPhoto) {
                            return (
                              <img 
                                src={mainPhoto} 
                                alt="Design" 
                                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                                onClick={() => setSelectedImage(mainPhoto)}
                              />
                            );
                          }
                          return (
                            <div className="w-full h-full flex items-center justify-center text-gray-300">
                              <ImageIcon className="w-16 h-16" />
                            </div>
                          );
                        })()}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent pointer-events-none" />
                      </div>

                      {/* Right: Summary Section */}
                      <div className="flex-1 space-y-6">
                        <div className="flex justify-between items-start">
                          <div>
                            <h4 className="text-3xl font-black text-gray-900 tracking-tighter uppercase">{drillingDesign.design_no}</h4>
                            <div className="flex items-center gap-3 mt-2">
                              {/* Variant Badges */}
                              <div className="flex flex-wrap gap-2">
                                {Array.from(new Set(designAnalysisData.map((i:any) => i.color))).filter(Boolean).map((color: any, i) => (
                                  <span key={i} className="px-3 py-1 bg-gray-100 text-[10px] font-black text-gray-600 rounded-full uppercase tracking-tighter">{color}</span>
                                ))}
                              </div>
                            </div>
                          </div>
                          
                          <div className="text-right">
                             {permissions.can_view_mrp && (
                               <div className="text-2xl font-black text-emerald-600">₹{Number(designAnalysisData[0]?.mrp || 0).toLocaleString('en-IN')}</div>
                             )}
                             <div className="text-[10px] font-black text-gray-400 uppercase tracking-widest mt-1">Design MRP</div>
                          </div>
                        </div>

                        {/* Inventory Stats */}
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                          {[
                            { label: 'Available', value: designAnalysisData.filter((i:any) => i.status.includes('Available')).length, icon: Package, color: 'emerald' },
                            { label: 'Total Qty', value: designAnalysisData.length, icon: Archive, color: 'blue' },
                            { label: 'Total Sold', value: designAnalysisData.filter((i:any) => i.status === 'Sold').length, icon: ShoppingCart, color: 'indigo' },
                            { label: 'In-Transit/Return', value: designAnalysisData.filter((i:any) => i.status.includes('Returned')).length, icon: Timer, color: 'rose' },
                          ].map((stat, i) => (
                            <div key={i} className={`bg-${stat.color}-50/50 p-4 rounded-2xl border border-${stat.color}-100`}>
                              <div className="flex items-center gap-2 mb-1">
                                <stat.icon className={`w-3.5 h-3.5 text-${stat.color}-600`} />
                                <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest">{stat.label}</span>
                              </div>
                              <div className={`text-xl font-black text-${stat.color}-700 tracking-tight`}>{stat.value}</div>
                            </div>
                          ))}
                        </div>

                        {/* Size Breakdown Pills */}
                        <div>
                          <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Live Stock by Size</p>
                          <div className="flex flex-wrap gap-3">
                            {Array.from(new Set(designAnalysisData.map((i:any) => i.size))).filter(Boolean).map((size: any, i) => {
                              const avail = designAnalysisData.filter((it:any) => it.size === size && it.status.includes('Available')).length;
                              const total = designAnalysisData.filter((it:any) => it.size === size).length;
                              return (
                                <div key={i} className="flex items-center bg-gray-50 border border-gray-100 rounded-xl px-4 py-2">
                                  <span className="text-sm font-black text-gray-900 mr-3">{size}</span>
                                  <span className={`text-[11px] font-black ${avail > 0 ? 'text-emerald-600' : 'text-gray-400'}`}>
                                    {avail} / {total}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Chronic Movement Ledger Table */}
                  <div className="space-y-4">
                    <div className="flex items-center gap-3 ml-2">
                      <div className="w-1.5 h-6 bg-blue-600 rounded-full" />
                      <h5 className="text-sm font-black text-gray-900 uppercase tracking-widest">Movement Audit Trail</h5>
                    </div>

                    <div className="bg-white border border-gray-100 rounded-[2rem] overflow-auto max-h-[500px] shadow-xl shadow-gray-200/50">
                      <table className="w-full border-collapse">
                        <thead className="sticky top-0 z-[15] bg-gray-50/95 backdrop-blur-sm shadow-sm">
                          <tr className="border-b border-gray-100">
                            <th className="px-8 py-5 text-left text-[11px] font-black text-gray-400 uppercase tracking-widest">Barcode Detail</th>
                            <th className="px-6 py-5 text-center text-[11px] font-black text-gray-400 uppercase tracking-widest">Variation</th>
                            <th className="px-6 py-5 text-center text-[11px] font-black text-gray-400 uppercase tracking-widest">Lifecycle Status</th>
                            <th className="px-6 py-5 text-center text-[11px] font-black text-gray-400 uppercase tracking-widest">In-Stock Date</th>
                            <th className="px-8 py-5 text-right text-[11px] font-black text-gray-400 uppercase tracking-widest">Disbursement Activity</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {designAnalysisData.map((trace: any, idx: number) => (
                            <tr key={idx} className="hover:bg-blue-50/20 transition-colors">
                              <td className="px-8 py-5">
                                <div className="font-black text-gray-900 tracking-tighter text-sm font-mono">{trace.barcode_structured || trace.barcode_id}</div>
                                {trace.barcode_structured && (
                                  <div className="text-[10px] font-medium text-gray-500 font-mono mt-0.5">Barcode: {trace.barcode_id}</div>
                                )}
                              </td>
                              <td className="px-6 py-5 text-center">
                                <span className="px-2 py-1 bg-gray-100 text-[10px] font-black text-gray-600 rounded uppercase">{trace.color} - {trace.size}</span>
                              </td>
                              <td className="px-6 py-5 text-center">
                                <span className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                                  trace.statusColor === 'emerald' ? 'bg-emerald-50 text-emerald-700 border-emerald-100' :
                                  trace.statusColor === 'blue' ? 'bg-blue-50 text-blue-700 border-blue-100' :
                                  'bg-rose-50 text-rose-700 border-rose-100'
                                }`}>
                                  {trace.status}
                                </span>
                              </td>
                              <td className="px-6 py-5 text-center text-xs font-bold text-gray-500">
                                {new Date(trace.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                              </td>
                              <td className="px-8 py-5 text-right">
                                {trace.sold_date && (
                                  <div className="flex flex-col items-end">
                                    <div className="text-xs font-black text-blue-600 uppercase">Sale Recorded</div>
                                    <div className="text-[10px] font-bold text-gray-400">{new Date(trace.sold_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}</div>
                                  </div>
                                )}
                                {trace.return_date && (
                                  <div className="flex flex-col items-end">
                                    <div className="text-xs font-black text-rose-600 uppercase">Return/Defective</div>
                                    <div className="text-[10px] font-bold text-gray-400">{new Date(trace.return_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}</div>
                                  </div>
                                )}
                                {!trace.sold_date && !trace.return_date && (
                                  <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest bg-emerald-50 px-2 py-1 rounded">On Shelf</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
            
            <div className="px-10 py-6 bg-white border-t border-gray-100 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
                <div className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em]">
                  Real-time Visual Ledger
                </div>
              </div>
              <Button 
                variant="outline"
                onClick={() => exportToCSV(
                  `design_visual_audit_${drillingDesign.design_no}.csv`,
                  ['Structured Barcode', 'Physical Barcode', 'Color', 'Size', 'Status', 'Date'],
                  designAnalysisData.map((d:any) => [d.barcode_structured || d.barcode_id, d.barcode_id, d.color, d.size, d.status, new Date(d.created_at).toLocaleDateString()])
                )}
                className="rounded-2xl font-black text-[10px] uppercase tracking-widest px-8 py-3 border-2 border-gray-100 hover:border-blue-500 hover:text-blue-600 transition-all duration-300 shadow-sm"
              >
                Export Audit Data
              </Button>
            </div>
          </div>
        </div>
      )}

      {showAdvancePrint && selectedAdvanceId && (
        <AdvanceReceiptPrint
          advanceId={selectedAdvanceId}
          onClose={() => {
            setShowAdvancePrint(false);
            setSelectedAdvanceId(null);
          }}
        />
      )}

      {selectedImage && (
        <div 
          className="fixed inset-0 bg-black/90 backdrop-blur-xl flex items-center justify-center z-[200] p-4 animate-in fade-in duration-300"
          onClick={() => setSelectedImage(null)}
        >
          <div className="relative max-w-5xl w-full max-h-full flex items-center justify-center animate-in zoom-in-95 duration-500">
            <button 
              className="absolute top-[-4rem] right-0 p-3 text-white/50 hover:text-white transition-colors"
              onClick={() => setSelectedImage(null)}
            >
              <X className="w-10 h-10" />
            </button>
            <img 
              src={selectedImage} 
              alt="Preview" 
              className="max-w-full max-h-[85vh] object-contain rounded-2xl shadow-2xl border-4 border-white/10"
            />
          </div>
        </div>
      )}

      {isExporting && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[250] p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-8 animate-in zoom-in-95 duration-300">
            <div className="flex flex-col items-center text-center">
              <div className="w-20 h-20 bg-blue-50 rounded-full flex items-center justify-center mb-6">
                <Download className="w-10 h-10 text-blue-600 animate-bounce" />
              </div>
              <h3 className="text-xl font-black text-gray-900 mb-2">Preparing {exportFormat} Report</h3>
              <p className="text-sm text-gray-500 mb-8">{exportStatus}</p>
              
              {exportTotal > 0 && (
                <div className="w-full">
                  <div className="flex justify-between items-end mb-2">
                    <span className="text-xs font-black text-blue-600 uppercase tracking-widest">Progress</span>
                    <span className="text-sm font-black text-gray-900">{Math.round((exportProgress/exportTotal)*100)}%</span>
                  </div>
                  <div className="w-full h-3 bg-gray-100 rounded-full overflow-hidden border border-gray-100 p-0.5">
                    <div 
                      className="h-full bg-blue-600 rounded-full transition-all duration-500 shadow-[0_0_10px_rgba(37,99,235,0.4)]"
                      style={{ width: `${(exportProgress/exportTotal)*100}%` }}
                    />
                  </div>
                  <div className="flex justify-between mt-3">
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                      {exportProgress.toLocaleString()} records
                    </span>
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                      of {exportTotal.toLocaleString()} total
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Customer Ledger Modal */}
      {selectedCustomerLedgerId && customerLedgerData && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in duration-200">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
              <div>
                <h2 className="text-2xl font-black text-gray-900 flex items-center">
                  <Users className="w-6 h-6 mr-2 text-blue-600" />
                  Customer Ledger
                </h2>
                <div className="flex items-center gap-4 mt-1">
                  <span className="text-sm font-bold text-gray-700 bg-white px-2 py-0.5 rounded border border-gray-200">{customerLedgerData.customer.name}</span>
                  <span className="text-sm font-mono text-gray-500">{customerLedgerData.customer.mobile}</span>
                  {customerLedgerData.customer.card_no && (
                    <span className="text-xs font-bold text-orange-600 bg-orange-50 px-2 py-0.5 rounded">Card: {customerLedgerData.customer.card_no}</span>
                  )}
                </div>
              </div>
              <button 
                onClick={() => setSelectedCustomerLedgerId(null)}
                className="p-2 hover:bg-red-50 hover:text-red-500 rounded-full transition-colors text-gray-400"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="flex-1 overflow-auto p-6 space-y-8">
              {/* Summary Cards */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                <div className="bg-gray-50 p-4 rounded-xl border border-gray-100">
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Total Purchases</p>
                  <p className="text-lg font-bold text-gray-900">₹{customerLedgerData.invoices.reduce((sum: number, inv: any) => sum + (parseFloat(inv.net_payable) || 0), 0).toLocaleString('en-IN')}</p>
                </div>
                <div className="bg-red-50 p-4 rounded-xl border border-red-100">
                  <p className="text-[10px] font-black text-red-400 uppercase tracking-widest mb-1">Total Returns</p>
                  <p className="text-lg font-bold text-red-600">₹{customerLedgerData.returns.reduce((sum: number, ret: any) => sum + (parseFloat(ret.total_return_amount) || 0), 0).toLocaleString('en-IN')}</p>
                </div>
                <div className="bg-emerald-50 p-4 rounded-xl border border-emerald-100">
                  <p className="text-[10px] font-black text-emerald-400 uppercase tracking-widest mb-1">Advance Balance</p>
                  <p className="text-lg font-bold text-emerald-600">₹{Number(customerLedgerData.summary?.advance_balance || 0).toLocaleString('en-IN')}</p>
                </div>
                <div className="bg-blue-50 p-4 rounded-xl border border-blue-100">
                  <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest mb-1">Coupon Balance</p>
                  <p className="text-lg font-bold text-blue-600">₹{Number(customerLedgerData.summary?.coupon_balance || 0).toLocaleString('en-IN')}</p>
                </div>
                <div className="bg-orange-50 p-4 rounded-xl border border-orange-100">
                  <p className="text-[10px] font-black text-orange-400 uppercase tracking-widest mb-1">Net Pending</p>
                  <p className="text-lg font-bold text-orange-600">₹{customerLedgerData.invoices.reduce((sum: number, inv: any) => sum + (parseFloat(inv.amount_pending) || 0), 0).toLocaleString('en-IN')}</p>
                </div>
              </div>

              {/* Transactions Timeline */}
              <div className="space-y-6">
                <h3 className="text-lg font-bold text-gray-800 flex items-center">
                  <Timer className="w-5 h-5 mr-2 text-gray-400" />
                  Transaction Timeline
                </h3>
                
                <div className="space-y-4">
                  {[...customerLedgerData.invoices.map((i: any) => ({ ...i, type: 'SALE', date: i.invoice_date, amount: i.net_payable })),
                    ...customerLedgerData.returns.map((r: any) => ({ ...r, type: 'RETURN', date: r.return_date, amount: r.total_return_amount })),
                    ...customerLedgerData.advances.map((a: any) => ({ ...a, type: 'ADVANCE', date: a.created_at, amount: a.amount })),
                    ...customerLedgerData.coupons.map((c: any) => ({ ...c, type: 'COUPON', date: c.created_at, amount: c.amount }))
                  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                  .map((t, idx) => (
                    <div key={idx} className="flex items-start gap-4 p-4 rounded-xl border border-gray-100 hover:border-blue-200 hover:bg-blue-50/10 transition-all">
                      <div className={`mt-1 p-2 rounded-lg ${
                        t.type === 'SALE' ? 'bg-blue-100 text-blue-600' :
                        t.type === 'RETURN' ? 'bg-red-100 text-red-600' :
                        t.type === 'ADVANCE' ? 'bg-emerald-100 text-emerald-600' :
                        'bg-purple-100 text-purple-600'
                      }`}>
                        {t.type === 'SALE' ? <ShoppingCart size={16} /> :
                         t.type === 'RETURN' ? <ArrowDown size={16} /> :
                         t.type === 'ADVANCE' ? <Banknote size={16} /> :
                         <Ticket size={16} />}
                      </div>
                      <div className="flex-1">
                        <div className="flex justify-between">
                          <span className="font-bold text-gray-900">
                            {t.type === 'SALE' ? `Sale - ${t.invoice_number}` :
                             t.type === 'RETURN' ? `Return - ${t.return_number}` :
                             t.type === 'ADVANCE' ? `Advance for ${t.sales_order?.order_number || 'Order'}` :
                             `Credit Coupon Issued - ${t.coupon_code}`}
                          </span>
                          <span className={`font-black ${
                            t.type === 'RETURN' ? 'text-red-600' : 'text-gray-900'
                          }`}>
                            {t.type === 'RETURN' ? '-' : ''}₹{parseFloat(t.amount as any).toLocaleString('en-IN')}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 mt-1 text-xs text-gray-500 font-medium">
                          <span>{new Date(t.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                          {t.type === 'SALE' && (
                            <span className={`px-2 py-0.5 rounded-full ${
                              t.payment_status === 'paid' ? 'bg-emerald-100 text-emerald-700' :
                              t.payment_status === 'partial' ? 'bg-orange-100 text-orange-700' :
                              'bg-red-100 text-red-700'
                            }`}>
                              {t.payment_status?.toUpperCase()}
                            </span>
                          )}
                          {t.type === 'SALE' && t.items && (
                            <span>{t.items.length} Items</span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex justify-end">
              <Button onClick={() => setSelectedCustomerLedgerId(null)} variant="outline" className="px-8">Close Ledger</Button>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'barcode-reconciliation' && barcodeReconData && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
              <CheckCircle className="w-6 h-6 text-blue-600" />
              Barcode Reconciliation Report
            </h3>
            <Button
              onClick={async () => {
                setIsExporting(true);
                try {
                  const res = await reportsApi.barcodeReconciliation({ 
                    ...reportFilters, 
                    exportMode: true 
                  });
                  const fullData = res.data.data || [];
                  const headers = ['Purchase Barcode', 'Match Status', 'Available Qty', 'Purchase Qty', 'Sale Qty', 'Invoice No', 'Invoice Date', 'Sale Barcode', 'Vendor', 'Design', 'Color', 'Size', 'HSN'];
                  const rows = fullData.map((item: any) => [
                    item.purchase_barcode || '-',
                    item.match_status || '-',
                    item.available_qty || 0,
                    item.purchase_qty || 0,
                    item.sale_qty || 0,
                    item.invoice_number || '-',
                    item.invoice_date ? new Date(item.invoice_date).toLocaleDateString() : '-',
                    item.sale_barcode || '-',
                    item.vendor_name || '-',
                    item.design_no || '-',
                    item.color_name || '-',
                    item.size_name || '-',
                    item.hsn || '-'
                  ]);
                  exportToCSV(`barcode-reconciliation-${startDate}-to-${endDate}.csv`, headers, rows);
                } catch (error) {
                  console.error('Export failed:', error);
                } finally {
                  setIsExporting(false);
                }
              }}
              className="bg-green-600 hover:bg-green-700 text-white"
              disabled={isExporting || barcodeReconData.length === 0}
            >
              <Download className="w-4 h-4 mr-2" />
              {isExporting ? 'Exporting...' : 'Export CSV'}
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-100 text-gray-700">
                  <th className="p-3 border-b border-gray-200">Purchase Barcode</th>
                  <th className="p-3 border-b border-gray-200">Match Status</th>
                  <th className="p-3 border-b border-gray-200 text-center">Avail Qty</th>
                  <th className="p-3 border-b border-gray-200 text-center">Purch Qty</th>
                  <th className="p-3 border-b border-gray-200 text-center">Sale Qty</th>
                  <th className="p-3 border-b border-gray-200">Invoice No</th>
                  <th className="p-3 border-b border-gray-200">Invoice Date</th>
                  <th className="p-3 border-b border-gray-200">Sale Barcode</th>
                  <th className="p-3 border-b border-gray-200">Vendor</th>
                  <th className="p-3 border-b border-gray-200">Design</th>
                  <th className="p-3 border-b border-gray-200">Color</th>
                  <th className="p-3 border-b border-gray-200">Size</th>
                  <th className="p-3 border-b border-gray-200">HSN</th>
                </tr>
              </thead>
              <tbody>
                {barcodeReconData.map((item: any, idx: number) => {
                  const hasMismatch = item.match_status !== '0';
                  return (
                    <tr key={idx} className={`border-b border-gray-100 hover:bg-gray-50 ${hasMismatch ? 'bg-red-50/50' : ''}`}>
                      <td className="p-3 font-mono text-blue-600">{item.purchase_barcode}</td>
                      <td className="p-3">
                        {hasMismatch ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-red-100 text-red-800">
                            Mismatch: {item.match_status}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800">
                            Match (0)
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-center font-bold text-emerald-600">{item.available_qty || 0}</td>
                      <td className="p-3 text-center">{item.purchase_qty || 0}</td>
                      <td className="p-3 text-center">{item.sale_qty || 0}</td>
                      <td className="p-3 font-medium">{item.invoice_number || '-'}</td>
                      <td className="p-3">{item.invoice_date ? new Date(item.invoice_date).toLocaleDateString() : '-'}</td>
                      <td className="p-3 font-mono">{item.sale_barcode || '-'}</td>
                      <td className="p-3 text-sm text-gray-700">{item.vendor_name || '-'}</td>
                      <td className="p-3 text-sm font-semibold">{item.design_no || '-'}</td>
                      <td className="p-3 text-sm">{item.color_name || '-'}</td>
                      <td className="p-3 text-sm">{item.size_name || '-'}</td>
                      <td className="p-3 text-sm text-gray-500">{item.hsn || '-'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            
            {barcodeReconDataRaw?.data?.length === 50 && (
              <div className="p-4 flex justify-center bg-white border-t">
                <Button 
                  type="button"
                  variant="outline" 
                  onClick={() => setBarcodeReconPage(p => p + 1)}
                  className="flex items-center gap-2 hover:bg-blue-50 border-blue-200 text-blue-700"
                >
                  <ArrowDown className="w-4 h-4" />
                  Load More Records
                </Button>
              </div>
            )}
            {barcodeReconData.length === 0 && !isLoadingBarcodeRecon && (
              <div className="text-center p-8 text-gray-500">
                No data found for the selected date range.
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'stock-ledger' && stockLedgerData && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
              <BarChart3 className="w-6 h-6 text-blue-600" />
              Stock Ledger Report (Opening & Closing)
            </h3>
            <Button
              onClick={async () => {
                setIsExporting(true);
                try {
                  const res = await reportsApi.stockLedger({ 
                    ...reportFilters, 
                    limit: 100000 
                  });
                  const fullData = res.data.data || [];
                  const headers = [
                    'Category', 'Design', 'Color', 'Size', 'HSN', 
                    'Physical Barcode', 'Structured Barcode', 'Cost', 'MRP', 
                    'Opening Stock', 'Purchased Qty', 'Cust Return Qty', 
                    'Sold Qty', 'Vend Return Qty', 'Closing Stock',
                    'Invoice No', 'Invoice Date', 'Vendor'
                  ];
                  const rows = fullData.map((item: any) => [
                    item.product_group,
                    item.design_no,
                    item.color,
                    item.size,
                    item.hsn,
                    item.barcode,
                    item.structured_barcode,
                    item.cost,
                    item.mrp,
                    item.opening_stock,
                    item.purchased_qty,
                    item.sales_return_qty,
                    item.sold_qty,
                    item.purchase_return_qty,
                    item.closing_stock,
                    item.po_no,
                    item.po_date,
                    item.vendor
                  ]);
                  exportToCSV(`stock-ledger-${startDate}-to-${endDate}.csv`, headers, rows);
                } catch (error) {
                  console.error('Export failed:', error);
                } finally {
                  setIsExporting(false);
                }
              }}
              className="bg-green-600 hover:bg-green-700 text-white"
              disabled={isExporting || stockLedgerData.length === 0}
            >
              <Download className="w-4 h-4 mr-2" />
              {isExporting ? 'Exporting...' : 'Export CSV'}
            </Button>
          </div>

          {/* Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-6 gap-4 mb-6">
            <div className="bg-blue-50 p-3 rounded-lg border border-blue-100 text-center">
              <span className="text-[10px] text-blue-600 uppercase font-black tracking-wider">Total Opening</span>
              <p className="text-lg font-black text-blue-800">{stockLedgerSummary.totalOpening || 0}</p>
            </div>
            <div className="bg-emerald-50 p-3 rounded-lg border border-emerald-100 text-center">
              <span className="text-[10px] text-emerald-600 uppercase font-black tracking-wider">Purchased (+)</span>
              <p className="text-lg font-black text-emerald-800">{stockLedgerSummary.totalPurchased || 0}</p>
            </div>
            <div className="bg-teal-50 p-3 rounded-lg border border-teal-100 text-center">
              <span className="text-[10px] text-teal-600 uppercase font-black tracking-wider">Cust Return (+)</span>
              <p className="text-lg font-black text-teal-800">{stockLedgerSummary.totalSalesReturn || 0}</p>
            </div>
            <div className="bg-orange-50 p-3 rounded-lg border border-orange-100 text-center">
              <span className="text-[10px] text-orange-600 uppercase font-black tracking-wider">Sold (-)</span>
              <p className="text-lg font-black text-orange-800">{stockLedgerSummary.totalSold || 0}</p>
            </div>
            <div className="bg-rose-50 p-3 rounded-lg border border-rose-100 text-center">
              <span className="text-[10px] text-rose-600 uppercase font-black tracking-wider">Vend Return (-)</span>
              <p className="text-lg font-black text-rose-800">{stockLedgerSummary.totalPurchaseReturn || 0}</p>
            </div>
            <div className="bg-indigo-50 p-3 rounded-lg border border-indigo-100 text-center">
              <span className="text-[10px] text-indigo-600 uppercase font-black tracking-wider">Total Closing</span>
              <p className="text-lg font-black text-indigo-800">{stockLedgerSummary.totalClosing || 0}</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-100 text-gray-700 text-sm whitespace-nowrap">
                  <th className="p-3 border-b border-gray-200">Category</th>
                  <th className="p-3 border-b border-gray-200">Design</th>
                  <th className="p-3 border-b border-gray-200">Color</th>
                  <th className="p-3 border-b border-gray-200">Size</th>
                  <th className="p-3 border-b border-gray-200">Barcode</th>
                  <th className="p-3 border-b border-gray-200 text-center">Cost</th>
                  <th className="p-3 border-b border-gray-200 text-center">MRP</th>
                  <th className="p-3 border-b border-gray-200 text-center">Opening</th>
                  <th className="p-3 border-b border-gray-200 text-center">Purchased</th>
                  <th className="p-3 border-b border-gray-200 text-center">Cust Rtn</th>
                  <th className="p-3 border-b border-gray-200 text-center">Sold</th>
                  <th className="p-3 border-b border-gray-200 text-center">Vend Rtn</th>
                  <th className="p-3 border-b border-gray-200 text-center">Closing</th>
                  <th className="p-3 border-b border-gray-200">Invoice No</th>
                  <th className="p-3 border-b border-gray-200">Vendor</th>
                </tr>
              </thead>
              <tbody className="text-sm">
                {stockLedgerData.map((item: any, idx: number) => (
                  <tr key={idx} className="border-b border-gray-100 hover:bg-gray-50 whitespace-nowrap">
                    <td className="p-3 text-gray-600">{item.product_group}</td>
                    <td className="p-3 font-semibold text-gray-800">{item.design_no}</td>
                    <td className="p-3 text-gray-600">{item.color}</td>
                    <td className="p-3 text-gray-600">{item.size}</td>
                    <td className="p-3 font-mono text-blue-600">
                      <div>{item.barcode}</div>
                      <div className="text-[10px] text-gray-400">{item.structured_barcode !== 'N/A' ? item.structured_barcode : ''}</div>
                    </td>
                    <td className="p-3 text-center text-gray-600">₹{item.cost}</td>
                    <td className="p-3 text-center text-gray-600">₹{item.mrp}</td>
                    <td className="p-3 text-center font-bold text-blue-600">{item.opening_stock}</td>
                    <td className="p-3 text-center font-semibold text-emerald-600">+{item.purchased_qty}</td>
                    <td className="p-3 text-center font-semibold text-teal-600">+{item.sales_return_qty}</td>
                    <td className="p-3 text-center font-semibold text-orange-600">-{item.sold_qty}</td>
                    <td className="p-3 text-center font-semibold text-rose-600">-{item.purchase_return_qty}</td>
                    <td className="p-3 text-center font-black text-indigo-700">{item.closing_stock}</td>
                    <td className="p-3 text-gray-600 font-medium">{item.po_no || '-'}</td>
                    <td className="p-3 text-gray-600 truncate max-w-[150px]" title={item.vendor}>{item.vendor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            
            {stockLedgerPagination.page < stockLedgerPagination.totalPages && (
              <div className="p-4 flex justify-center bg-white border-t">
                <Button 
                  type="button"
                  variant="outline" 
                  onClick={() => setStockLedgerPage(p => p + 1)}
                  className="flex items-center gap-2 hover:bg-blue-50 border-blue-200 text-blue-700"
                >
                  <ArrowDown className="w-4 h-4" />
                  Load More Records
                </Button>
              </div>
            )}
            {stockLedgerData.length === 0 && !isLoadingStockLedger && (
              <div className="text-center p-8 text-gray-500">
                No data found for the selected date range.
              </div>
            )}
          </div>
        </div>
      )}
      {activeTab === 'payment-mode-report' && paymentModeData && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <div>
              <h3 className="text-2xl font-bold text-gray-800 font-[Outfit]">Payment Mode Report</h3>
              <p className="text-sm text-gray-500">All payments from Sales, Receipts &amp; Advances — grouped by mode for Tally reconciliation</p>
            </div>
            <Button
              type="button"
              onClick={() => {
                const headers = ['Date', 'Source', 'Mode', 'Tally Ledger', 'Customer', 'Mobile', 'Reference', 'Amount'];
                const filteredDetails = pmFilter === 'all' 
                  ? paymentModeData.details 
                  : paymentModeData.details.filter((d: any) => d.mode === pmFilter);
                  
                const rows = filteredDetails.map((d: any) => [
                  new Date(d.date).toLocaleDateString(),
                  d.source, d.mode, d.tally_ledger, d.customer, d.mobile, d.reference,
                  parseFloat(d.amount).toFixed(2)
                ]);
                exportToCSV(`payment-mode-report-${startDate}-to-${endDate}.csv`, headers, rows);
              }}
              className="px-4 py-2 flex items-center bg-green-600 hover:bg-green-700 text-white shadow-md rounded-lg"
            >
              <Download className="w-4 h-4 mr-2" />Export to CSV
            </Button>
          </div>

          {/* Tally-Equivalent Comparison Panel */}
          {paymentModeData.tally_summary && (
            <div className="mb-6 p-5 rounded-2xl bg-gradient-to-br from-slate-800 to-slate-900 text-white">
              <p className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-3">
                ⚡ Tally-Equivalent View — Compare directly with Tally ledger balances
              </p>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {Object.entries(paymentModeData.tally_summary as Record<string, number>).filter(([, v]) => v > 0).map(([ledger, amt]) => (
                  <div key={ledger} className="bg-white/10 rounded-xl p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-300 mb-1">{ledger}</p>
                    <p className="text-lg font-black text-white">₹{amt.toLocaleString('en-IN')}</p>
                    <p className="text-[9px] text-slate-400 mt-0.5">Match this in Tally → {ledger}</p>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-slate-500 mt-3">
                ℹ️ "Others" & "Exchange" mode amounts are merged into Retail Cash (Tally fallback). Advance = applied on invoices only.
              </p>
            </div>
          )}

          {/* Raw Breakdown Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            {PM_MODES.filter(k => (paymentModeData.summary as any)[k] > 0).map(k => (
              <div key={k} className="bg-gray-50 border border-gray-200 p-4 rounded-xl">
                <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">{k}</p>
                <p className="text-xl font-black text-gray-800">₹{((paymentModeData.summary as any)[k] || 0).toLocaleString('en-IN')}</p>
                <p className="text-[10px] text-gray-400 mt-0.5">→ {PM_TALLY_MAP[k]}</p>
              </div>
            ))}
          </div>

          {/* Grand Total Banner */}
          <div className="bg-gradient-to-r from-indigo-600 to-blue-600 p-4 rounded-xl text-white flex justify-between items-center mb-6">
            <span className="font-bold text-sm uppercase tracking-widest">Total Collections</span>
            <span className="text-2xl font-black">₹{PM_MODES.reduce((s, k) => s + ((paymentModeData.summary as any)[k] || 0), 0).toLocaleString('en-IN')}</span>
          </div>

          {/* Filter Buttons */}
          <div className="flex flex-wrap gap-2 mb-4">
            <button onClick={() => setPmFilter('all')} className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${pmFilter === 'all' ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>All</button>
            {PM_MODES.map(k => (paymentModeData.summary as any)[k] > 0 && (
              <button key={k} onClick={() => setPmFilter(k)} className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${pmFilter === k ? 'bg-gray-800 text-white border-gray-800' : `${PM_MODE_COLORS[k]} border-transparent hover:opacity-80`}`}>{k}</button>
            ))}
          </div>

          {/* Table */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="overflow-auto max-h-[550px]">
              <table className="w-full border-collapse">
                <thead className="sticky top-0 z-10 bg-gray-50 shadow-sm">
                  <tr>
                    <th className="px-5 py-3 text-left text-xs font-black text-gray-500 uppercase tracking-widest">Date</th>
                    <th className="px-5 py-3 text-left text-xs font-black text-gray-500 uppercase tracking-widest">Customer</th>
                    <th className="px-5 py-3 text-left text-xs font-black text-gray-500 uppercase tracking-widest">Source</th>
                    <th className="px-5 py-3 text-left text-xs font-black text-gray-500 uppercase tracking-widest">Mode</th>
                    <th className="px-5 py-3 text-left text-xs font-black text-gray-500 uppercase tracking-widest">Tally Ledger</th>
                    <th className="px-5 py-3 text-left text-xs font-black text-gray-500 uppercase tracking-widest">Reference</th>
                    <th className="px-5 py-3 text-right text-xs font-black text-gray-500 uppercase tracking-widest">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {(pmFilter === 'all' ? paymentModeData.details : paymentModeData.details.filter((d: any) => d.mode === pmFilter)).length === 0 ? (
                    <tr><td colSpan={7} className="px-5 py-8 text-center text-gray-500">No records found.</td></tr>
                  ) : (
                    (pmFilter === 'all' ? paymentModeData.details : paymentModeData.details.filter((d: any) => d.mode === pmFilter)).map((item: any, idx: number) => (
                      <tr key={idx} className="hover:bg-gray-50 transition-colors">
                        <td className="px-5 py-3 text-sm text-gray-600">
                          {new Date(item.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                        </td>
                        <td className="px-5 py-3">
                          <div className="font-semibold text-gray-800 text-sm">{item.customer}</div>
                          <div className="text-[10px] text-gray-400 font-mono">{item.mobile}</div>
                        </td>
                        <td className="px-5 py-3 text-sm text-gray-500">{item.source}</td>
                        <td className="px-5 py-3">
                          <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${PM_MODE_COLORS[item.mode] || 'bg-gray-100 text-gray-700'}`}>{item.mode}</span>
                        </td>
                        <td className="px-5 py-3 text-xs text-indigo-600 font-mono">{item.tally_ledger}</td>
                        <td className="px-5 py-3 text-xs text-gray-500 font-mono">{item.reference}</td>
                        <td className="px-5 py-3 text-right font-black text-gray-900">₹{parseFloat(item.amount).toLocaleString('en-IN', { minimumFractionDigits: 0 })}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'tally-payload-audit' && tallyPayloadAuditData && (
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <div>
              <h3 className="text-2xl font-bold text-gray-800 font-[Outfit] flex items-center">
                <ShieldCheck className="w-6 h-6 mr-2 text-green-600" />
                Tally Payload Audit
              </h3>
              <p className="text-sm text-gray-500 mt-1">
                Source of Truth: This report reads exactly what was transmitted to Tally via the API payload.
              </p>
            </div>
            <Button
              type="button"
              onClick={() => {
                const headers = ['Ledger', 'Total Debit', 'Total Credit', 'Net Balance'];
                const rows = tallyPayloadAuditData.summary.map((d: any) => [
                  d.ledger, d.debit, d.credit, d.net
                ]);
                exportToCSV(`tally-payload-audit-${startDate}-to-${endDate}.csv`, headers, rows);
              }}
              className="px-4 py-2 flex items-center bg-green-600 hover:bg-green-700 text-white shadow-md rounded-lg"
            >
              <Download className="w-4 h-4 mr-2" />Export Summary
            </Button>
          </div>

          <div className="bg-slate-50 rounded-xl border border-slate-200 overflow-hidden mb-8">
            <div className="bg-slate-800 text-white px-5 py-3 font-bold text-sm flex justify-between items-center">
              <span>Ledger Summary (Trial Balance View)</span>
              <span className="text-xs font-normal text-slate-300">Based on Synced Vouchers Only</span>
            </div>
            <table className="w-full">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200">
                  <th className="px-5 py-3 text-left text-xs font-bold text-slate-600 uppercase">Tally Ledger</th>
                  <th className="px-5 py-3 text-right text-xs font-bold text-red-600 uppercase">Total Debit</th>
                  <th className="px-5 py-3 text-right text-xs font-bold text-green-600 uppercase">Total Credit</th>
                  <th className="px-5 py-3 text-right text-xs font-bold text-slate-800 uppercase">Net Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tallyPayloadAuditData.summary.map((s: any, i: number) => (
                  <tr key={i} className="hover:bg-white transition-colors">
                    <td className="px-5 py-3 text-sm font-bold text-indigo-700 font-mono">{s.ledger}</td>
                    <td className="px-5 py-3 text-right text-sm text-red-600">₹{s.debit.toLocaleString('en-IN')}</td>
                    <td className="px-5 py-3 text-right text-sm text-green-600">₹{s.credit.toLocaleString('en-IN')}</td>
                    <td className="px-5 py-3 text-right text-sm font-black text-slate-800">
                      ₹{Math.abs(s.net).toLocaleString('en-IN')} {s.net > 0 ? 'Dr' : s.net < 0 ? 'Cr' : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h4 className="font-bold text-gray-800 mb-3 uppercase tracking-wider text-sm">Voucher Breakdown</h4>
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="overflow-auto max-h-[400px]">
              <table className="w-full border-collapse">
                <thead className="sticky top-0 z-10 bg-gray-50 shadow-sm">
                  <tr>
                    <th className="px-5 py-3 text-left text-xs font-black text-gray-500 uppercase">Date</th>
                    <th className="px-5 py-3 text-left text-xs font-black text-gray-500 uppercase">Voucher Type</th>
                    <th className="px-5 py-3 text-left text-xs font-black text-gray-500 uppercase">Reference</th>
                    <th className="px-5 py-3 text-left text-xs font-black text-gray-500 uppercase">Ledger Affected</th>
                    <th className="px-5 py-3 text-right text-xs font-black text-gray-500 uppercase">Debit (Dr)</th>
                    <th className="px-5 py-3 text-right text-xs font-black text-gray-500 uppercase">Credit (Cr)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {tallyPayloadAuditData.details.map((d: any, idx: number) => (
                    <tr key={idx} className="hover:bg-gray-50">
                      <td className="px-5 py-2 text-xs text-gray-600">
                        {new Date(d.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </td>
                      <td className="px-5 py-2 text-xs font-medium text-gray-800">{d.voucherType}</td>
                      <td className="px-5 py-2 text-xs font-mono text-gray-500">{d.voucherNumber}</td>
                      <td className="px-5 py-2 text-xs font-mono text-indigo-600">{d.ledger}</td>
                      <td className="px-5 py-2 text-right text-xs text-red-600">{d.transactionType === 'debit' ? `₹${d.amount.toLocaleString('en-IN')}` : '-'}</td>
                      <td className="px-5 py-2 text-right text-xs text-green-600">{d.transactionType === 'credit' ? `₹${d.amount.toLocaleString('en-IN')}` : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'wallet-ledger' && <WalletLedger />}
    </div>
  );
}
