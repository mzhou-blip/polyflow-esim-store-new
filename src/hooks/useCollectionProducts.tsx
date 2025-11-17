import { useInfiniteQuery } from '@tanstack/react-query';
import { storefrontApiRequest, COLLECTION_PRODUCTS_QUERY, ShopifyProduct } from '@/lib/shopify';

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
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isPending,
    isFetchingNextPage,
    isError,
    error,
  } = useInfiniteQuery({
    queryKey: ['collection-products', collectionHandle, pageSize],
    queryFn: async ({ pageParam = null }) => {
      if (!collectionHandle) return null;

      const res = await storefrontApiRequest(COLLECTION_PRODUCTS_QUERY, {
        handle: collectionHandle,
        first: pageSize,
        after: pageParam,
      });

      if (!res?.data?.collection) {
        throw new Error('Collection not found');
      }

      const edges = res.data.collection.products.edges as ShopifyProduct[];
      const pageInfo = res.data.collection.products.pageInfo;
      const title = res.data.collection.title;

      return { edges, pageInfo, title };
    },
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) =>
      lastPage?.pageInfo?.hasNextPage ? lastPage.pageInfo.endCursor : undefined,
    enabled: !!collectionHandle,
    retry: 1,
    refetchOnWindowFocus: false,
  });

  const products = data?.pages?.flatMap((p) => p?.edges ?? []) ?? [];
  const collectionTitle = data?.pages?.[0]?.title ?? null;
  const lastPage = data?.pages?.[data.pages.length - 1];
  const endCursor = lastPage?.pageInfo?.endCursor ?? null;

  return {
    products,
    collectionTitle,
    hasNextPage: !!hasNextPage,
    endCursor,
    isLoading: isPending,
    isFetchingMore: isFetchingNextPage,
    isError,
    error: (error as Error) ?? null,
    fetchMore: async () => {
      if (hasNextPage) await fetchNextPage();
    },
  };
}
