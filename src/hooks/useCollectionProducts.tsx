import { useInfiniteQuery } from '@tanstack/react-query';
import { storefrontApiRequest, ShopifyProduct } from '@/lib/shopify';

const COLLECTION_WITH_PRODUCTS_QUERY = `
  query GetCollectionProducts($handle: String!, $first: Int!, $after: String) {
    collectionByHandle(handle: $handle) {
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
      products(first: $first, after: $after) {
        pageInfo {
          hasNextPage
          endCursor
        }
        edges {
          node {
            id
            title
            description
            handle
            tags
            priceRange {
              minVariantPrice {
                amount
                currencyCode
              }
            }
            images(first: 5) {
              edges {
                node {
                  url
                  altText
                }
              }
            }
            variants(first: 10) {
              edges {
                node {
                  id
                  title
                  sku
                  price {
                    amount
                    currencyCode
                  }
                  availableForSale
                  selectedOptions {
                    name
                    value
                  }
                }
              }
            }
            options {
              name
              values
            }
            roamCode: metafield(namespace: "roam", key: "product_code") {
              value
            }
            regionCodes: metafield(namespace: "roam", key: "region_codes") {
              value
            }
            dataBytes: metafield(namespace: "roam", key: "data_bytes") {
              value
            }
            dataDisplay: metafield(namespace: "roam", key: "data_display") {
              value
            }
            durationAmount: metafield(namespace: "roam", key: "duration_amount") {
              value
            }
            durationUnit: metafield(namespace: "roam", key: "duration_unit") {
              value
            }
            durationDisplay: metafield(namespace: "roam", key: "duration_display") {
              value
            }
            networkCoverage: metafield(namespace: "roam", key: "network_coverage") {
              value
            }
          }
        }
      }
    }
  }
`;

export function useCollectionProducts(collectionHandle: string, pageSize: number = 50) {
  return useInfiniteQuery({
    queryKey: ['collection-products', collectionHandle, pageSize],
    queryFn: async ({ pageParam = null }) => {
      const data = await storefrontApiRequest(COLLECTION_WITH_PRODUCTS_QUERY, {
        handle: collectionHandle,
        first: pageSize,
        after: pageParam
      });
      
      if (!data?.data?.collectionByHandle) {
        throw new Error('Collection not found');
      }

      const collection = data.data.collectionByHandle;
      
      return {
        collection: {
          id: collection.id,
          title: collection.title,
          handle: collection.handle,
          description: collection.description,
          image: collection.image,
          minPrice: collection.minPrice?.value,
          bestNetwork: collection.bestNetwork?.value,
        },
        products: collection.products.edges as ShopifyProduct[],
        pageInfo: collection.products.pageInfo
      };
    },
    getNextPageParam: (lastPage) => {
      return lastPage.pageInfo.hasNextPage ? lastPage.pageInfo.endCursor : undefined;
    },
    initialPageParam: null,
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000, // 10 minutes
  });
}
