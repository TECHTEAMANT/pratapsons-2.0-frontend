-- Add ledger_freight and ledger_freight_gst_rate to purchase_returns
ALTER TABLE purchase_returns ADD COLUMN ledger_freight numeric DEFAULT 0;
ALTER TABLE purchase_returns ADD COLUMN ledger_freight_gst_rate integer DEFAULT 5;
