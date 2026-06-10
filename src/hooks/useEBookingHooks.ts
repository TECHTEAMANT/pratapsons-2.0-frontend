import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { bookingsApi } from '../lib/api';


export const useBookings = (filters: any = {}) => {
  return useQuery({
    queryKey: ['bookings', 'e-bookings', filters],
    queryFn: async () => {
      const res = await bookingsApi.findAll(filters);
      if (!res.success) throw new Error(res.message || 'Failed to fetch bookings');
      return res.data;
    },
    staleTime: 1000 * 60 * 5,
  });
};

export const useCreateBooking = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: unknown) => bookingsApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
};

export const useCancelBooking = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('e_bookings')
        .update({ status: 'cancelled' })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
};

// useBarcodeDetails is no longer needed as item enrichment is handled by the backend SQL joins.
