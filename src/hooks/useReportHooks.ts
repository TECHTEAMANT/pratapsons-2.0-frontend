import { useQuery } from '@tanstack/react-query';
import { reportsApi, purchaseReturnsApi } from '../lib/api';
import { supabase } from '../lib/supabase';

export interface ReportFilter {
  startDate: string;
  endDate: string;
  vendorId?: string;
  floorId?: string;
  sortField?: string;
  sortDirection?: 'asc' | 'desc';
}

export const useSalesReport = (filters: ReportFilter & { page?: number; limit?: number; summaryOnly?: boolean; exportMode?: boolean }, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'sales', filters],
    queryFn: async () => {
      const res = await reportsApi.sales({ 
        startDate: filters.startDate, 
        endDate: filters.endDate,
        vendorId: filters.vendorId,
        floorId: filters.floorId,
        page: filters.page,
        limit: filters.limit,
        summaryOnly: filters.summaryOnly,
        exportMode: filters.exportMode
      });

      const summary = res.data;
      const detailedList = res.data.detailedList || [];

      return { 
        summary, 
        detailedList, 
        page: res.data.page, 
        limit: res.data.limit, 
        hasMore: res.data.hasMore 
      };
    },
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const useSalesAnalysisReport = (filters: ReportFilter & { page?: number; limit?: number; exportMode?: boolean }, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'sales-analysis', filters],
    queryFn: async () => {
      const res = await reportsApi.salesAnalysis({ 
        startDate: filters.startDate, 
        endDate: filters.endDate,
        vendorId: filters.vendorId,
        floorId: filters.floorId,
        page: filters.page,
        limit: filters.limit,
        exportMode: filters.exportMode,
        sortField: filters.sortField,
        sortDirection: filters.sortDirection
      });

      return res.data;
    },
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const usePurchaseReport = (filters: ReportFilter & { page?: number; limit?: number }, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'purchase', filters],
    queryFn: async () => {
      const res = await reportsApi.purchases({ 
        startDate: filters.startDate, 
        endDate: filters.endDate, 
        vendorId: filters.vendorId !== 'undefined' ? filters.vendorId : undefined,
        page: filters.page,
        limit: filters.limit
      });

      const data = res.data?.data || {};
      const summary = data.summary || data;
      const detailedList = data.detailedList || [];

      return { 
        summary, 
        detailedList,
        page: data.page,
        limit: data.limit,
        hasMore: data.hasMore
      };
    },
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const useInventoryAnalysis = (filters: ReportFilter & { 
  page?: number; 
  limit?: number;
  barcode?: string;
  design?: string;
  productGroup?: string;
  size?: string;
  color?: string;
  poInvoiceNumber?: string;
}, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'inventory', filters],
    queryFn: async () => {
      const res = await reportsApi.inventory({
        startDate: filters.startDate,
        endDate: filters.endDate,
        vendorId: filters.vendorId || undefined,
        floorId: filters.floorId || undefined,
        sortField: filters.sortField,
        sortDirection: filters.sortDirection,
        page: filters.page,
        limit: filters.limit,
        design: filters.design,
        barcode: filters.barcode,
        productGroup: filters.productGroup,
        size: filters.size,
        color: filters.color,
        poInvoiceNumber: filters.poInvoiceNumber
      });
      return res.data;
    },
    enabled: enabled,
    staleTime: 1000 * 60 * 10,
  });
};

export const useProfitabilityReport = (filters: ReportFilter, view: 'sales' | 'purchase' | 'vendor', enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'profitability', view, filters],
    queryFn: async () => {
      const apiFn = view === 'sales' ? reportsApi.profitability : reportsApi.purchaseAnalysis;
      const res = await apiFn({ 
        startDate: filters.startDate, 
        endDate: filters.endDate,
        vendorId: filters.vendorId,
        floorId: filters.floorId
      });
      return res.data;
    },
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const useVendorProfitabilityReport = (filters: ReportFilter, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'vendor-profitability', filters],
    queryFn: async () => {
      const res = await reportsApi.vendorProfitability({ 
        startDate: filters.startDate, 
        endDate: filters.endDate,
        floorId: filters.floorId
      });
      return res.data;
    },
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const usePendingPaymentsReport = (enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'pending-payments'],
    queryFn: async () => {
      const res = await reportsApi.pendingPayments();
      // Backend returns { success: true, data: { invoices: [], receipts: {} } }
      return res.data || { invoices: [], receipts: {} };
    },
    enabled: enabled,
    staleTime: 1000 * 60 * 5,
  });
};

export const useCashFlowAnalysis = (filters: ReportFilter, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'cash-flow', filters],
    queryFn: async () => {
      const res = await reportsApi.cash({ 
        startDate: filters.startDate, 
        endDate: filters.endDate,
        vendorId: filters.vendorId,
        floorId: filters.floorId
      });
      return res.data;
    },
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const useTopSellingReport = (filters: ReportFilter, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'top-selling', filters],
    queryFn: () => reportsApi.topSelling({ 
      startDate: filters.startDate, 
      endDate: filters.endDate,
      vendorId: filters.vendorId,
      floorId: filters.floorId
    }).then(res => res.data),
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const useSlowMovingReport = (enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'slow-moving'],
    queryFn: () => reportsApi.slowMoving({ days: 30 }).then(res => res.data),
    enabled: enabled,
    staleTime: 1000 * 60 * 30, // Slow moving stock doesn't change often
  });
};

export const useCustomerAnalysisReport = (enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'customers'],
    queryFn: () => reportsApi.customers().then(res => res.data),
    enabled: enabled,
    staleTime: 1000 * 60, // 1 minute for fresher data
  });
};

export const useFloorwiseSalesReport = (filters: ReportFilter, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'floorwise', filters],
    queryFn: () => reportsApi.floorwiseSales({ 
      startDate: filters.startDate, 
      endDate: filters.endDate,
      vendorId: filters.vendorId,
      floorId: filters.floorId
    }).then(res => res.data),
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const useDefectiveStockReport = (filters: ReportFilter, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'defective', filters],
    queryFn: async () => {
      const { data } = await supabase
        .from('defective_stock')
        .select(`
          *,
          item:product_items(
            barcode_id, design_no,
            product_group:product_groups(name),
            color:colors(name), size:sizes(name)
          ),
          marked_by:users(name)
        `)
        .gte('marked_at', filters.startDate)
        .lte('marked_at', filters.endDate)
        .order('marked_at', { ascending: false });
      return data || [];
    },
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const useProductGroupAnalysisReport = (filters: ReportFilter, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'product-groups', filters],
    queryFn: async () => {
      let query = supabase
        .from('barcode_batches')
        .select(`*, product_group:product_groups(name)`)
        .gte('created_at', filters.startDate)
        .lte('created_at', filters.endDate)
        .limit(5000);

      if (filters.vendorId) query = query.eq('vendor_id', filters.vendorId);
      if (filters.floorId) query = query.eq('floor_id', filters.floorId);

      const { data } = await query;
      if (!data) return [];

      const groupMap = new Map<string, any>();
      data.forEach((item: any) => {
        const groupName = item.product_group?.name || 'Unknown';
        if (groupMap.has(groupName)) {
          const existing = groupMap.get(groupName);
          existing.totalIn += Number(item.total_quantity || 0);
          existing.totalOut += (Number(item.total_quantity || 0)) - (Number(item.available_quantity || 0));
          existing.remaining += Number(item.available_quantity || 0);
        } else {
          groupMap.set(groupName, {
            name: groupName,
            totalIn: Number(item.total_quantity || 0),
            totalOut: (Number(item.total_quantity || 0)) - (Number(item.available_quantity || 0)),
            remaining: Number(item.available_quantity || 0),
          });
        }
      });
      return Array.from(groupMap.values()).sort((a, b) => a.name.localeCompare(b.name));
    },
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 10,
  });
};

export const usePurchaseAnalysisReport = (filters: ReportFilter & { exportMode?: boolean }, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'purchase-analysis', filters],
    queryFn: async () => {
      const res = await reportsApi.purchaseAnalysis({ 
        startDate: filters.startDate, 
        endDate: filters.endDate, 
        vendorId: filters.vendorId,
        exportMode: filters.exportMode
      });
      // Backend returns { success: true, data: { summary: {...}, details: [...] } }
      return res.data?.data || res.data || { summary: { totalCost: 0, totalMRP: 0, totalItems: 0 }, details: [] };
    },
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const usePurchaseReturnAnalysisReport = (filters: ReportFilter & { page?: number; limit?: number }, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'purchase-returns', filters],
    queryFn: async () => {
      // The backend actually returns { success: true, data: [...] } for /api/purchase-returns/items
      // Let's use api.get directly for the correct endpoint.
      const res = await purchaseReturnsApi.getItems({
        'gte_purchase_return.return_date': filters.startDate,
        'lte_purchase_return.return_date': filters.endDate,
        vendorId: filters.vendorId
      });
      return res.data || [];
    },
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const useSalesReturnAnalysisReport = (filters: ReportFilter & { page?: number; limit?: number }, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'sales-return-analysis', filters],
    queryFn: async () => {
      const res = await reportsApi.salesReturns({ 
        startDate: filters.startDate, 
        endDate: filters.endDate,
        page: filters.page,
        limit: filters.limit
      });
      const data = res.data;
      return {
        summary: data.summary,
        details: data.details || [],
        page: data.page,
        limit: data.limit,
        hasMore: data.hasMore
      };
    },
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const useLoyaltyAnalysisReport = (filters: ReportFilter, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'loyalty-analysis', filters],
    queryFn: () => reportsApi.loyaltyAnalysis({ startDate: filters.startDate, endDate: filters.endDate }).then(res => res.data),
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const useAdvanceAnalysisReport = (filters: ReportFilter, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'advances', filters],
    queryFn: () => reportsApi.advances({ startDate: filters.startDate, endDate: filters.endDate }).then(res => res.data),
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const usePendingDeliveryAnalysisReport = (enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'pending-deliveries-report'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('sales_invoice_items')
        .select(`
          *,
          invoice:sales_invoices!sales_invoice_items_invoice_id_fkey(
            invoice_number, invoice_date, customer_name, customer_mobile, salesman_id
          )
        `)
        .eq('delivered', false)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return data || [];
    },
    enabled: enabled,
    staleTime: 1000 * 60 * 5,
  });
};

export const useApprovalAnalysisReport = (filters: ReportFilter, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'approvals', filters],
    queryFn: () => reportsApi.approval({ startDate: filters.startDate, endDate: filters.endDate }).then(res => res.data),
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const useVendorAnalysisReport = (filters: ReportFilter, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'vendor-analysis', filters],
    queryFn: () => reportsApi.vendorAnalysis({ 
      startDate: filters.startDate, 
      endDate: filters.endDate,
      vendorId: filters.vendorId,
      sortField: filters.sortField,
      sortDirection: filters.sortDirection
    }).then(res => res.data),
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const useBarcodeTracer = (barcode: string, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'barcode-tracer', barcode],
    queryFn: async () => {
      if (!barcode) return [];
      const { data, error } = await supabase
        .from('sales_invoice_items')
        .select('*')
        .eq('barcode_8digit', barcode)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return data || [];
    },
    enabled: enabled && !!barcode,
    staleTime: 1000 * 60 * 5,
  });
};

export const useDesignAnalysisReport = (filters: { design_no: string, vendorId?: string }, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'design-analysis', filters],
    queryFn: () => reportsApi.designAnalysis(filters).then(res => res.data),
    enabled: enabled && !!filters.design_no,
    staleTime: 1000 * 60 * 5,
  });
};

export const useCustomerCreditReport = (filters: ReportFilter, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'customer-credits', filters],
    queryFn: () => reportsApi.customerCredits(filters).then(res => res.data),
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const useCustomerLedger = (customerId: string, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'customer-ledger', customerId],
    queryFn: () => reportsApi.customerLedger(customerId).then(res => res.data),
    enabled: enabled && !!customerId,
    staleTime: 1000 * 60 * 5,
  });
};

export const useBarcodeReconciliationReport = (filters: ReportFilter & { page?: number; limit?: number }, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'barcode-reconciliation', filters],
    queryFn: () => reportsApi.barcodeReconciliation(filters).then(res => res.data),
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const useStockLedgerReport = (filters: ReportFilter & { 
  page?: number; 
  limit?: number;
  barcode?: string;
  design?: string;
  productGroup?: string;
  size?: string;
  color?: string;
}, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'stock-ledger', filters],
    queryFn: () => reportsApi.stockLedger(filters).then(res => res.data),
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const usePaymentModeReport = (filters: ReportFilter, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'payment-mode-report', filters],
    queryFn: () => reportsApi.paymentModeReport({ startDate: filters.startDate, endDate: filters.endDate }).then(res => res.data),
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};

export const useTallyPayloadAuditReport = (filters: ReportFilter, enabled: boolean) => {
  return useQuery({
    queryKey: ['reports', 'tally-payload-audit', filters],
    queryFn: () => reportsApi.tallyPayloadAudit({ startDate: filters.startDate, endDate: filters.endDate }).then(res => res.data),
    enabled: enabled && !!filters.startDate && !!filters.endDate,
    staleTime: 1000 * 60 * 5,
  });
};
