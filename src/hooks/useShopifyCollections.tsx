import { useQuery } from '@tanstack/react-query';
import { storefrontApiRequest, ShopifyCollection } from '@/lib/shopify';

const COLLECTIONS_QUERY = `
  query GetCollections($first: Int!) {
    collections(first: $first) {
      edges {
        node {
          id
          title
          handle
          description
          image {
            url
            altText
          }
          minPrice: metafield(namespace: "custom", key: "min_price") {
            value
          }
          bestNetwork: metafield(namespace: "custom", key: "best_network") {
            value
          }
        }
      }
    }
  }
`;

export function useShopifyCollections(limit: number = 250) {
  return useQuery({
    queryKey: ['shopify-collections', limit],
    queryFn: async () => {
      const data = await storefrontApiRequest(COLLECTIONS_QUERY, { first: limit });
      
      if (!data?.data?.collections?.edges) {
        throw new Error('Failed to fetch collections');
      }

      const collections = data.data.collections.edges as ShopifyCollection[];
      
      console.log(`📦 Fetched ${collections.length} collections`);
      
      return collections;
    },
    staleTime: 10 * 60 * 1000, // 10 minutes
    gcTime: 30 * 60 * 1000, // 30 minutes
  });
}

export function categorizeCollections(collections: ShopifyCollection[]) {
  const multiRegion: ShopifyCollection[] = [];
  const singleRegion: ShopifyCollection[] = [];
  
  collections.forEach(collection => {
    const title = collection.node.title;
    const isMultiRegion = title.includes('Multi') || 
                          title.includes('Global') || 
                          title.includes('Europe') ||
                          title.includes('Asia') ||
                          title.includes('Africa') ||
                          title.includes('Americas') ||
                          title.includes('Caribbean') ||
                          title.includes('Middle East') ||
                          title.includes('Oceania') ||
                          title.includes('North America') ||
                          title.includes('South America') ||
                          title.includes('Central America');
    
    if (isMultiRegion) {
      multiRegion.push(collection);
    } else {
      singleRegion.push(collection);
    }
  });
  
  return { multiRegion, singleRegion };
}
