import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { salesApi } from '../lib/api';

export const useInvoices = (filters: any) => {
  return useQuery({
    queryKey: ['sales', 'invoices', filters],
    queryFn: async () => {
      const res = await salesApi.getInvoices(filters);
      if (!res.success) throw new Error(res.error || 'Failed to fetch invoices');
      return res; // Return full response for pagination
    },
    staleTime: 1000 * 60, // 1 minute
  });
};

export const useInvoice = (id: string | null) => {
  return useQuery({
    queryKey: ['sales', 'invoice', id],
    queryFn: async () => {
      if (!id) return null;
      const res = await salesApi.getInvoiceById(id);
      if (!res.success) throw new Error(res.error || 'Failed to fetch invoice');
      return res.data;
    },
    enabled: !!id,
  });
};

export const useCreateInvoice = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: any) => {
      const res = await salesApi.createInvoice(data);
      if (!res.success) throw new Error(res.error || 'Failed to create invoice');
      return res.data;
    },
    onSuccess: () => {
      // Invalidate the invoices list to trigger a silent background refresh
      queryClient.invalidateQueries({ queryKey: ['sales', 'invoices'] });
    },
  });
};

export const useUpdateInvoice = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: any }) => {
      const res = await salesApi.updateInvoice(id, data);
      if (!res.success) throw new Error(res.error || 'Failed to update invoice');
      return res.data;
    },
    onSuccess: (_data, variables) => {
      // Invalidate both the list and the specific invoice
      queryClient.invalidateQueries({ queryKey: ['sales', 'invoices'] });
      queryClient.invalidateQueries({ queryKey: ['sales', 'invoice', variables.id] });
    },
  });
};
