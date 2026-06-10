-- Fix: Update sales_invoices where net_payable = 0 but amount_paid or amount_pending is set
-- This recovers net_payable for legacy invoices saved with a bug.
-- Safe: only updates where net_payable IS 0 AND total_mrp > 0 (i.e., real invoices, not empty ones).

UPDATE sales_invoices
SET net_payable = amount_paid + amount_pending
WHERE net_payable = 0
  AND total_mrp > 0
  AND (amount_paid > 0 OR amount_pending > 0);
