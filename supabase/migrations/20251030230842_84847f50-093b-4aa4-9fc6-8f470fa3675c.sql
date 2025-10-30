-- Add variant_sku column to cart_items table
ALTER TABLE public.cart_items 
ADD COLUMN IF NOT EXISTS variant_sku text;