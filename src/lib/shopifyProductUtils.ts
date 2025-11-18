import { ShopifyProduct } from './shopify';
import { ParsedESimProfile } from './esimDataMapper';

/**
 * Extract the primary image URL from a Shopify product
 */
export function getProductImage(product: ShopifyProduct | null | undefined): string | null {
  if (!product?.node?.images?.edges?.[0]?.node?.url) {
    return null;
  }
  return product.node.images.edges[0].node.url;
}

/**
 * Find a product by Shopify product ID (handles both numeric and GID formats)
 */
export function findProductById(
  products: ShopifyProduct[],
  productId: string | null | undefined
): ShopifyProduct | null {
  if (!productId || !products.length) return null;

  return products.find(p => {
    const nodeId = p.node.id;
    // Match exact ID or extract numeric ID from GID format
    if (nodeId === productId) return true;
    
    // Handle GID format: gid://shopify/Product/123456
    const numericMatch = nodeId.match(/\/(\d+)$/);
    if (numericMatch && numericMatch[1] === productId) return true;
    
    return false;
  }) || null;
}

/**
 * Find a product by variant SKU
 */
export function findProductBySku(
  products: ShopifyProduct[],
  sku: string | null | undefined
): ShopifyProduct | null {
  if (!sku || !products.length) return null;

  return products.find(p => 
    p.node.variants.edges.some(v => v.node.sku === sku)
  ) || null;
}

/**
 * Find a product by Roam product code (matches roamCode metafield or SKU)
 */
export function findProductByRoamCode(
  products: ShopifyProduct[],
  roamCode: string | null | undefined
): ShopifyProduct | null {
  if (!roamCode || !products.length) return null;

  return products.find(p => {
    // Check roamCode metafield
    if (p.node.roamCode?.value === roamCode) return true;
    
    // Check variant SKUs
    return p.node.variants.edges.some(v => v.node.sku === roamCode);
  }) || null;
}

/**
 * Match an eSIM profile to a Shopify product using multiple strategies
 * Priority: product_id > variant_sku > roam_code
 */
export function matchESimToProduct(
  esim: ParsedESimProfile,
  products: ShopifyProduct[]
): ShopifyProduct | null {
  if (!products.length) return null;

  // Strategy 1: Match by product_id from order items
  if (esim.orderItems?.product_id) {
    const match = findProductById(products, esim.orderItems.product_id);
    if (match) return match;
  }

  // Strategy 2: Match by variant_sku from order items
  if (esim.orderItems?.variant_sku) {
    const match = findProductBySku(products, esim.orderItems.variant_sku);
    if (match) return match;
  }

  // Strategy 3: Match by roam product code
  if (esim.productCode) {
    const match = findProductByRoamCode(products, esim.productCode);
    if (match) return match;
  }

  return null;
}

/**
 * Match an order item to a Shopify product
 */
export function matchOrderItemToProduct(
  orderItem: any,
  products: ShopifyProduct[]
): ShopifyProduct | null {
  if (!products.length) return null;

  // Try product_id first
  if (orderItem.product_id) {
    const match = findProductById(products, orderItem.product_id);
    if (match) return match;
  }

  // Try variant_sku
  if (orderItem.variant_sku) {
    const match = findProductBySku(products, orderItem.variant_sku);
    if (match) return match;
  }

  return null;
}
