import { useQuery } from '@tanstack/react-query';
import { storefrontApiRequest, COLLECTIONS_QUERY, ShopifyCollection } from '@/lib/shopify';

export function useShopifyCollections(limit: number = 250) {
  return useQuery({
    queryKey: ['shopify-collections', limit],
    queryFn: async () => {
      const data = await storefrontApiRequest(COLLECTIONS_QUERY, { first: limit });
      
      if (!data?.data?.collections?.edges) {
        throw new Error('Failed to fetch collections');
      }

      const collections = data.data.collections.edges as ShopifyCollection[];
      
      console.group('🏷️ Collections Fetched');
      console.log(`📦 Total collections: ${collections.length}`);
      
      // Sample first 3 collections for inspection
      collections.slice(0, 3).forEach((collection, index) => {
        console.group(`Collection ${index + 1}: ${collection.node.title}`);
        console.log('Handle:', collection.node.handle);
        console.log('Products Count:', collection.node.productsCount);
        console.log('Min Price:', collection.node.minPrice?.value || 'N/A');
        console.log('Best Network:', collection.node.bestNetwork?.value || 'N/A');
        console.log('Image:', collection.node.image?.url ? 'Available' : 'N/A');
        console.groupEnd();
      });
      
      console.groupEnd();

      return collections;
    },
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000, // 10 minutes
  });
}
