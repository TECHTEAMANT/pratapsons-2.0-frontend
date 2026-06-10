import { useQuery } from '@tanstack/react-query';
import { customersApi } from '../lib/api';

export const useCustomerByMobile = (mobile: string) => {
  return useQuery({
    queryKey: ['customers', 'mobile', mobile],
    queryFn: async () => {
      if (!mobile || (mobile.length !== 10 && mobile.length !== 9)) return null;
      try {
        const res = await customersApi.findByMobile(mobile);
        if (res.success && res.data) return res.data;
        return null;
      } catch (err: any) {
        if (err.status === 404) return null;
        throw err;
      }
    },
    enabled: mobile.length === 10 || mobile.length === 9,
    staleTime: 1000 * 10, // 10 seconds (reduce from 30 mins to avoid stale 'Not Found' results)
    retry: (failureCount, error: any) => {
      if (error?.status === 404) return false;
      return failureCount < 3;
    }
  });
};

export const useCustomerCreditBalance = (mobile: string) => {
  return useQuery({
    queryKey: ['customers', 'credit', mobile],
    queryFn: async () => {
      if (!mobile) return 0;
      try {
        const res = await customersApi.getCreditBalance(mobile);
        return res.data || 0;
      } catch (err: any) {
        if (err.status === 404) return 0;
        throw err;
      }
    },
    enabled: !!mobile,
    retry: (failureCount, error: any) => {
      if (error?.status === 404) return false;
      return failureCount < 3;
    }
  });
};
