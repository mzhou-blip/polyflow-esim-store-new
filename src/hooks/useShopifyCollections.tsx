import { useQuery } from '@tanstack/react-query';
import { storefrontApiRequest, COLLECTIONS_QUERY, ShopifyCollection } from '@/lib/shopify';
import { toast } from 'sonner';

export function useShopifyCollections(limit: number = 250) {
  return useQuery({
    queryKey: ['shopify-collections', limit],
    queryFn: async () => {
      try {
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
          console.log('Min Price:', collection.node.minPrice?.value || 'N/A');
          console.log('Best Network:', collection.node.bestNetwork?.value || 'N/A');
          console.log('Image:', collection.node.image?.url ? 'Available' : 'N/A');
          console.groupEnd();
        });
        
        console.groupEnd();

        return collections;
      } catch (error) {
        console.error('❌ Failed to fetch collections:', error);
        toast.error('Failed to load collections', {
          description: 'Please try refreshing the page'
        });
        throw error;
      }
    },
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000, // 10 minutes
  });
}
