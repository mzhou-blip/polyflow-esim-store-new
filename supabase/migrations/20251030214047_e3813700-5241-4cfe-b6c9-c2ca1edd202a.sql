-- Add new columns to orders table for Roam integration
ALTER TABLE orders 
ADD COLUMN roam_order_id TEXT,
ADD COLUMN roam_transaction_ref TEXT,
ADD COLUMN roam_status TEXT,
ADD COLUMN roam_items_status JSONB,
ADD COLUMN fulfillment_attempts INT DEFAULT 0,
ADD COLUMN last_fulfillment_error TEXT,
ADD COLUMN fulfillment_completed_at TIMESTAMPTZ,
ADD COLUMN estimated_fulfillment_time TIMESTAMPTZ,
ADD COLUMN idempotency_key TEXT UNIQUE;

-- Create product mapping table
CREATE TABLE product_roam_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shopify_product_id TEXT NOT NULL,
  shopify_variant_id TEXT,
  roam_product_code TEXT NOT NULL,
  expected_price INT NOT NULL,
  product_name TEXT,
  region TEXT,
  data_amount INT,
  data_unit TEXT,
  duration INT,
  duration_unit TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(shopify_product_id, shopify_variant_id)
);

-- Add RLS policies for product_roam_mappings
ALTER TABLE product_roam_mappings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public can read product mappings"
ON product_roam_mappings FOR SELECT
TO public
USING (true);

CREATE POLICY "Authenticated users can manage product mappings"
ON product_roam_mappings FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);