-- Add quantity to purchase_return_items
ALTER TABLE purchase_return_items ADD COLUMN IF NOT EXISTS quantity integer NOT NULL DEFAULT 1;
