import { useQuery } from '@tanstack/react-query';
import { storefrontApiRequest, COLLECTION_PRODUCTS_QUERY, ShopifyProduct } from '@/lib/shopify';
import { useState } from 'react';

interface CollectionProductsResult {
  products: ShopifyProduct[];
  collectionTitle: string | null;
  hasNextPage: boolean;
  endCursor: string | null;
  isLoading: boolean;
  isFetchingMore: boolean;
  isError: boolean;
  error: Error | null;
  fetchMore: () => Promise<void>;
}

export function useCollectionProducts(
  collectionHandle: string,
  pageSize: number = 50
): CollectionProductsResult {
  const [allProducts, setAllProducts] = useState<ShopifyProduct[]>([]);
  const [collectionTitle, setCollectionTitle] = useState<string | null>(null);
  const [endCursor, setEndCursor] = useState<string | null>(null);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [isFetchingMore, setIsFetchingMore] = useState(false);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['collection-products', collectionHandle, pageSize],
    queryFn: async () => {
      if (!collectionHandle) return null;

      const data = await storefrontApiRequest(COLLECTION_PRODUCTS_QUERY, {
        handle: collectionHandle,
        first: pageSize,
        after: null,
      });

      if (!data?.data?.collection) {
        throw new Error('Collection not found');
      }

      const products = data.data.collection.products.edges as ShopifyProduct[];
      const pageInfo = data.data.collection.products.pageInfo;
      const title = data.data.collection.title;

      setAllProducts(products);
      setCollectionTitle(title);
      setEndCursor(pageInfo.endCursor);
      setHasNextPage(pageInfo.hasNextPage);

      console.log(`📦 Loaded ${products.length} products from collection: ${collectionHandle}`);

      return {
        products,
        pageInfo,
      };
    },
    enabled: !!collectionHandle,
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000, // 10 minutes
  });

  const fetchMore = async () => {
    if (!hasNextPage || isFetchingMore || !endCursor) return;

    setIsFetchingMore(true);
    try {
      const data = await storefrontApiRequest(COLLECTION_PRODUCTS_QUERY, {
        handle: collectionHandle,
        first: pageSize,
        after: endCursor,
      });

      if (data?.data?.collection?.products) {
        const newProducts = data.data.collection.products.edges as ShopifyProduct[];
        const pageInfo = data.data.collection.products.pageInfo;

        setAllProducts((prev) => [...prev, ...newProducts]);
        setEndCursor(pageInfo.endCursor);
        setHasNextPage(pageInfo.hasNextPage);

        console.log(`📦 Loaded ${newProducts.length} more products (total: ${allProducts.length + newProducts.length})`);
      }
    } catch (error) {
      console.error('Error fetching more products:', error);
    } finally {
      setIsFetchingMore(false);
    }
  };

  return {
    products: allProducts,
    collectionTitle,
    hasNextPage,
    endCursor,
    isLoading,
    isFetchingMore,
    isError,
    error: error as Error | null,
    fetchMore,
  };
}
