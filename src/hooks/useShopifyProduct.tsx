import { useQuery } from '@tanstack/react-query';
import { storefrontApiRequest, PRODUCT_BY_ID_QUERY } from '@/lib/shopify';

export function useShopifyProduct(rawProductId: string | number | null | undefined) {
  return useQuery({
    queryKey: ['shopify-product', rawProductId],
    queryFn: async () => {
      if (!rawProductId) return null;

      const asString = String(rawProductId);

      // If it's already a GID, use as-is; otherwise convert numeric ID to GID format
      const id = asString.startsWith('gid://')
        ? asString
        : `gid://shopify/Product/${asString}`;

      const data = await storefrontApiRequest(PRODUCT_BY_ID_QUERY, { id });
      
      if (!data?.data?.product) {
        return null;
      }

      // Wrap in the same structure as PRODUCTS_QUERY for consistency
      return {
        node: data.data.product
      };
    },
    enabled: !!rawProductId,
    staleTime: 10 * 60 * 1000, // 10 minutes
    gcTime: 30 * 60 * 1000, // 30 minutes
  });
}
