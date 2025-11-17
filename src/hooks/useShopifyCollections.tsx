import { useQuery } from '@tanstack/react-query';
import { storefrontApiRequest, COLLECTIONS_QUERY, ShopifyCollection } from '@/lib/shopify';
import { toast } from 'sonner';

export function useShopifyCollections(limit: number = 250) {
  return useQuery({
    queryKey: ['shopify-collections'],
    queryFn: async () => {
      try {
        let allCollections: ShopifyCollection[] = [];
        let hasNextPage = true;
        let cursor: string | null = null;
        let pageCount = 0;
        
        while (hasNextPage) {
          pageCount++;
          const data = await storefrontApiRequest(COLLECTIONS_QUERY, { 
            first: 250,
            after: cursor 
          });
          
          if (!data?.data?.collections) {
            throw new Error('Failed to fetch collections');
          }

          const page = data.data.collections;
          allCollections = [...allCollections, ...page.edges];
          
          hasNextPage = page.pageInfo?.hasNextPage || false;
          cursor = page.pageInfo?.endCursor || null;
        }
        
        console.group('🏷️ Collections Fetched');
        console.log(`📄 Pages fetched: ${pageCount}`);
        console.log(`📦 Total collections: ${allCollections.length}`);
        
        // Sample first 3 collections for inspection
        allCollections.slice(0, 3).forEach((collection, index) => {
          console.group(`Collection ${index + 1}: ${collection.node.title}`);
          console.log('Handle:', collection.node.handle);
          console.log('Min Price:', collection.node.minPrice?.value || 'N/A');
          if (collection.node.minPrice?.value) {
            const parsed = Math.round(parseFloat(collection.node.minPrice.value) * 100);
            console.log('→ Converted to cents:', parsed);
          }
          console.log('Best Network:', collection.node.bestNetwork?.value || 'N/A');
          if (collection.node.bestNetwork?.value) {
            console.log('→ After trim:', `"${collection.node.bestNetwork.value.trim()}"`);
          }
          console.log('Image:', collection.node.image?.url ? 'Available' : 'N/A');
          console.groupEnd();
        });
        
        console.groupEnd();

        return allCollections;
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
