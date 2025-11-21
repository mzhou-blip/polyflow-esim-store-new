-- Add product_image_url column to esim_profiles table
ALTER TABLE esim_profiles 
ADD COLUMN product_image_url TEXT NULL;

COMMENT ON COLUMN esim_profiles.product_image_url IS 'Shopify product image URL captured from order line item';