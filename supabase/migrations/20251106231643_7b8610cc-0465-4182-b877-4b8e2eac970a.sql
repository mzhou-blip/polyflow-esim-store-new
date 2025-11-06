-- Add documentation for line_item_id in orders.items JSONB structure
COMMENT ON COLUMN orders.items IS 'JSONB array with structure: [{
  product_id: string,
  variant_id: string,
  line_item_id: string,  -- Shopify line item ID (required for fulfillment API)
  product_title: string,
  variant_title: string,
  variant_sku: string,
  quantity: number,
  price: number,
  currency: string,
  image_url: string
}]';