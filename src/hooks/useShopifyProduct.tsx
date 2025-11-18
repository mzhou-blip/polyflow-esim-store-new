import { useQuery } from '@tanstack/react-query';
import { storefrontApiRequest, PRODUCT_BY_ID_QUERY } from '@/lib/shopify';

export function useShopifyProduct(productId: string | null | undefined) {
  return useQuery({
    queryKey: ['shopify-product', productId],
    queryFn: async () => {
      if (!productId) return null;

      const data = await storefrontApiRequest(PRODUCT_BY_ID_QUERY, { id: productId });
      
      if (!data?.data?.product) {
        return null;
      }

      // Wrap in the same structure as PRODUCTS_QUERY for consistency
      return {
        node: data.data.product
      };
    },
    enabled: !!productId,
    staleTime: 10 * 60 * 1000, // 10 minutes
    gcTime: 30 * 60 * 1000, // 30 minutes
  });
}
