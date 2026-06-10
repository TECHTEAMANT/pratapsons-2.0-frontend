-- Add ledger_discount to purchase_returns
ALTER TABLE purchase_returns ADD COLUMN ledger_discount numeric DEFAULT 0;

-- Add discount to purchase_return_items
ALTER TABLE purchase_return_items ADD COLUMN discount numeric DEFAULT 0;
