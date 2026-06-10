-- Migration to support Multi-Invoice Payment Receipts
-- Date: 2026-03-13

-- 1. Create payment_receipt_items table
CREATE TABLE IF NOT EXISTS payment_receipt_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_id uuid NOT NULL REFERENCES payment_receipts(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES sales_invoices(id) ON DELETE CASCADE,
  amount_paid numeric NOT NULL CHECK (amount_paid > 0),
  created_at timestamptz DEFAULT now()
);

-- 2. Modify payment_receipts table
-- Make invoice_id and invoice_number nullable
ALTER TABLE payment_receipts 
ALTER COLUMN invoice_id DROP NOT NULL,
ALTER COLUMN invoice_number DROP NOT NULL;

-- Add payment_details JSONB for multiple payment modes breakdown
ALTER TABLE payment_receipts 
ADD COLUMN IF NOT EXISTS payment_details jsonb;

-- 3. Update existing data (Optional but good for consistency)
-- Move existing single invoice payment to payment_receipt_items
INSERT INTO payment_receipt_items (receipt_id, invoice_id, amount_paid)
SELECT id, invoice_id, amount_received 
FROM payment_receipts 
WHERE invoice_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- 4. Triggers for Balance Management

-- Drop old triggers from payment_receipts
DROP TRIGGER IF EXISTS trg_update_invoice_on_receipt_insert ON payment_receipts;
DROP TRIGGER IF EXISTS trg_update_invoice_on_receipt_delete ON payment_receipts;

-- Create function for payment_receipt_items
CREATE OR REPLACE FUNCTION update_invoice_on_receipt_item_change()
RETURNS TRIGGER AS $$
DECLARE
  v_invoice_id uuid;
  v_amount numeric;
BEGIN
  IF (TG_OP = 'INSERT') THEN
    v_invoice_id := NEW.invoice_id;
    v_amount := NEW.amount_paid;
    
    UPDATE sales_invoices
    SET 
      amount_paid = COALESCE(amount_paid, 0) + v_amount,
      amount_pending = GREATEST(0, net_payable - (COALESCE(amount_paid, 0) + v_amount)),
      payment_status = CASE
        WHEN net_payable - (COALESCE(amount_paid, 0) + v_amount) <= 0 THEN 'paid'
        WHEN (COALESCE(amount_paid, 0) + v_amount) > 0 THEN 'partial'
        ELSE 'pending'
      END
    WHERE id = v_invoice_id;
    
    RETURN NEW;
  ELSIF (TG_OP = 'DELETE') THEN
    v_invoice_id := OLD.invoice_id;
    v_amount := OLD.amount_paid;
    
    UPDATE sales_invoices
    SET 
      amount_paid = GREATEST(0, COALESCE(amount_paid, 0) - v_amount),
      amount_pending = LEAST(net_payable, COALESCE(amount_pending, 0) + v_amount),
      payment_status = CASE
        WHEN net_payable - (GREATEST(0, COALESCE(amount_paid, 0) - v_amount)) <= 0 THEN 'paid'
        WHEN (GREATEST(0, COALESCE(amount_paid, 0) - v_amount)) > 0 THEN 'partial'
        ELSE 'pending'
      END
    WHERE id = v_invoice_id;
    
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Create triggers on payment_receipt_items
DROP TRIGGER IF EXISTS trg_receipt_item_change ON payment_receipt_items;
CREATE TRIGGER trg_receipt_item_change
  AFTER INSERT OR DELETE ON payment_receipt_items
  FOR EACH ROW
  EXECUTE FUNCTION update_invoice_on_receipt_item_change();

-- Add RLS for new table
ALTER TABLE payment_receipt_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read receipt items"
  ON payment_receipt_items FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Users can create receipt items"
  ON payment_receipt_items FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Users can delete receipt items"
  ON payment_receipt_items FOR DELETE
  TO authenticated
  USING (true);
