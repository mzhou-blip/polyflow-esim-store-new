import { useParams, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ProductCard } from "@/components/ProductCard";
import { useCollectionProducts } from "@/hooks/useCollectionProducts";
import { Header } from "@/components/Header";
import { Loader2 } from "lucide-react";
import { useEffect } from "react";
import { useInView } from "react-intersection-observer";

export default function CollectionProducts() {
  const { collectionHandle } = useParams<{ collectionHandle: string }>();
  const navigate = useNavigate();
  const { ref, inView } = useInView();
  
  const {
    data,
    isLoading,
    isError,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage
  } = useCollectionProducts(collectionHandle || '', 50);

  // Auto-load more when scrolling to bottom
  useEffect(() => {
    if (inView && hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [inView, hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <div className="text-center py-16">
          <p className="text-destructive">Error: {error.message}</p>
          <Button onClick={() => navigate('/')} className="mt-4">
            Back to Home
          </Button>
        </div>
      </div>
    );
  }

  const collection = data?.pages[0]?.collection;
  const allProducts = data?.pages.flatMap(page => page.products) || [];

  return (
    <div className="min-h-screen bg-background">
      <Header />
      
      <div className="container mx-auto px-4 py-8">
        <Button 
          variant="ghost" 
          onClick={() => navigate('/')}
          className="mb-6"
        >
          ← Back to Home
        </Button>

        {/* Collection Header */}
        <div className="mb-8">
          {collection?.image && (
            <img 
              src={collection.image.url}
              alt={collection.image.altText || collection.title}
              className="w-full max-w-md mx-auto h-64 object-cover rounded-lg mb-4"
            />
          )}
          <h1 className="text-4xl font-bold mb-2">{collection?.title}</h1>
          {collection?.description && (
            <p className="text-muted-foreground">{collection.description}</p>
          )}
          <div className="flex gap-4 mt-4">
            {collection?.minPrice && (
              <span className="text-primary font-bold">From ${collection.minPrice}</span>
            )}
            {collection?.bestNetwork && (
              <span className="text-sm text-muted-foreground">{collection.bestNetwork}</span>
            )}
          </div>
        </div>

        {/* Products Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {allProducts.map((product) => (
            <ProductCard key={product.node.id} product={product} />
          ))}
        </div>

        {/* Infinite Scroll Trigger */}
        <div ref={ref} className="flex justify-center py-8">
          {isFetchingNextPage && (
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          )}
          {!hasNextPage && allProducts.length > 0 && (
            <p className="text-muted-foreground">All products loaded</p>
          )}
        </div>
      </div>
    </div>
  );
}
