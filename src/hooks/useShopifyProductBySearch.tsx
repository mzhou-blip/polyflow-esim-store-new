import { useQuery } from '@tanstack/react-query';
import { storefrontApiRequest, PRODUCTS_SEARCH_QUERY } from '@/lib/shopify';

export function useShopifyProductBySearch(searchQuery: string | null | undefined) {
  return useQuery({
    queryKey: ['shopify-product-search', searchQuery],
    queryFn: async () => {
      if (!searchQuery) return null;

      const data = await storefrontApiRequest(PRODUCTS_SEARCH_QUERY, { 
        query: searchQuery,
        first: 5 
      });
      
      if (!data?.data?.products?.edges || data.data.products.edges.length === 0) {
        return null;
      }

      // Return first matching product in the same format as useShopifyProduct
      return data.data.products.edges[0];
    },
    enabled: !!searchQuery,
    staleTime: 10 * 60 * 1000, // 10 minutes
    gcTime: 30 * 60 * 1000, // 30 minutes
  });
}
