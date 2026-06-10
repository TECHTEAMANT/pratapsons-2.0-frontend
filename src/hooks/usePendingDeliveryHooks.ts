import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';

export interface PendingDeliveryItem {
  id: string;
  invoice_id: string;
  invoice_number: string;
  invoice_date: string;
  customer_mobile: string;
  customer_name: string;
  barcode_8digit: string;
  design_no: string;
  product_description: string;
  selling_price: number;
  delivered: boolean;
  delivery_date?: string;
  expected_delivery_date: string | null;
  net_payable: number;
  amount_paid: number;
  amount_pending: number;
  payment_status: string;
}

const fetchDeliveries = async (delivered: boolean) => {
  const { data, error } = await supabase
    .from('sales_invoice_items')
    .select(`
      id,
      barcode_8digit,
      design_no,
      product_description,
      selling_price,
      delivered,
      delivery_date,
      expected_delivery_date,
      sales_invoice:sales_invoices!inner(
        id,
        invoice_number,
        invoice_date,
        customer_mobile,
        customer_name,
        net_payable,
        amount_paid,
        amount_pending,
        payment_status
      )
    `)
    .eq('delivered', delivered)
    .order(delivered ? 'delivery_date' : 'expected_delivery_date', { 
      ascending: !delivered, 
      nullsFirst: false 
    });

  if (error) throw error;

  return (data || []).map((item: any) => {
    const inv = item.sales_invoice || item.invoice;
    return {
      id: item.id,
      invoice_id: inv?.id,
      invoice_number: inv?.invoice_number,
      invoice_date: inv?.invoice_date,
      customer_mobile: inv?.customer_mobile,
      customer_name: inv?.customer_name,
      barcode_8digit: item.barcode_8digit,
      design_no: item.design_no,
      product_description: item.product_description,
      selling_price: Number(item.selling_price) || 0,
      delivered: item.delivered,
      delivery_date: item.delivery_date,
      expected_delivery_date: item.expected_delivery_date,
      net_payable: Number(inv?.net_payable) || 0,
      amount_paid: Number(inv?.amount_paid) || 0,
      amount_pending: Number(inv?.amount_pending) || 0,
      payment_status: inv?.payment_status,
    };
  }) as PendingDeliveryItem[];
};

export const usePendingDeliveries = () => {
  return useQuery({
    queryKey: ['deliveries', 'pending'],
    queryFn: () => fetchDeliveries(false),
    staleTime: 1000 * 60 * 5, // 5 minutes
  });
};

export const useDeliveredItems = () => {
  return useQuery({
    queryKey: ['deliveries', 'delivered'],
    queryFn: () => fetchDeliveries(true),
    staleTime: 1000 * 60 * 5,
  });
};

export const useMarkAsDelivered = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (itemIds: string[]) => {
      const { data, error } = await supabase
        .from('sales_invoice_items')
        .update({
          delivered: true,
          delivery_date: new Date().toISOString().split('T')[0],
        })
        .in('id', itemIds)
        .select();

      if (error) throw error;
      if (!data || data.length === 0) throw new Error('No items were updated');
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['deliveries'] });
    },
  });
};

export const useMarkForAlteration = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (itemIds: string[]) => {
      const { error } = await supabase
        .from('sales_invoice_items')
        .update({
          delivered: false,
          delivery_date: null,
        })
        .in('id', itemIds);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['deliveries'] });
    },
  });
};
