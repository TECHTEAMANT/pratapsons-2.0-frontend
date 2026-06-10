/*
  # Add Additional Charges Tracking to Sales Invoices

  1. New Columns:
    - `additional_charges_base` (numeric) - Taxable part of extra charges
    - `additional_charges_gst_rate` (numeric) - GST rate for charges (default 18%)
    - `additional_charges_gst` (numeric) - GST amount for charges
    - `additional_charges_total` (numeric) - Total amount (Base + GST)
  
  2. Rationale:
    - Many historical invoices had "Alteration" or "Delivery" fees added in UI but not saved to the DB.
    - These columns ensure future invoices persist these fields correctly.
*/

DO $$
BEGIN
  -- 1. Add additional_charges_base
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'sales_invoices' AND column_name = 'additional_charges_base'
  ) THEN
    ALTER TABLE sales_invoices ADD COLUMN additional_charges_base numeric DEFAULT 0;
  END IF;

  -- 2. Add additional_charges_gst_rate
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'sales_invoices' AND column_name = 'additional_charges_gst_rate'
  ) THEN
    ALTER TABLE sales_invoices ADD COLUMN additional_charges_gst_rate numeric DEFAULT 18;
  END IF;

  -- 3. Add additional_charges_gst
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'sales_invoices' AND column_name = 'additional_charges_gst'
  ) THEN
    ALTER TABLE sales_invoices ADD COLUMN additional_charges_gst numeric DEFAULT 0;
  END IF;

  -- 4. Add additional_charges_total
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'sales_invoices' AND column_name = 'additional_charges_total'
  ) THEN
    ALTER TABLE sales_invoices ADD COLUMN additional_charges_total numeric DEFAULT 0;
  END IF;

END $$;
