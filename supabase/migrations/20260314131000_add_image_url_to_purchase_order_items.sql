-- Add image_url column to purchase_order_items table
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'purchase_order_items' 
        AND column_name = 'image_url'
    ) THEN
        ALTER TABLE purchase_order_items ADD COLUMN image_url text;
    END IF;
END $$;
