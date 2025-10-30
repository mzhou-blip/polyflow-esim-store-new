import { useQuery } from '@tanstack/react-query';
import { storefrontApiRequest, PRODUCTS_QUERY, ShopifyProduct } from '@/lib/shopify';

export function useShopifyProducts(limit: number = 250) {
  return useQuery({
    queryKey: ['shopify-products', limit],
    queryFn: async () => {
      const data = await storefrontApiRequest(PRODUCTS_QUERY, { first: limit });
      
      if (!data?.data?.products?.edges) {
        throw new Error('Failed to fetch products');
      }

      return data.data.products.edges as ShopifyProduct[];
    },
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000, // 10 minutes
  });
}

export function getRoamProductCode(product: ShopifyProduct): string | null {
  // First check metafield
  if (product.node.roamCode?.value) {
    return product.node.roamCode.value;
  }
  
  // Fallback to variant SKU
  const firstVariant = product.node.variants.edges[0];
  if (firstVariant?.node.sku) {
    return firstVariant.node.sku;
  }
  
  return null;
}

export function getProductMetadata(product: ShopifyProduct) {
  return {
    roamCode: product.node.roamCode?.value || null,
    regionCodes: product.node.regionCodes?.value || null,
    dataDisplay: product.node.dataDisplay?.value || null,
    durationDisplay: product.node.durationDisplay?.value || null,
    networkType: product.node.networkType?.value || '4G/5G',
    networkCoverage: product.node.networkCoverage?.value 
      ? JSON.parse(product.node.networkCoverage.value) 
      : null,
    activationMethod: product.node.activationMethod?.value || 'Automatic',
  };
}
