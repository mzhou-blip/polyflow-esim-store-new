import { useParams, useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { ProductCard } from "@/components/ProductCard";
import { useCollectionProducts } from "@/hooks/useCollectionProducts";
import { categorizeProductType, getRegionCodes, getNetworkCoverage, parseCollectionTitle } from "@/lib/productDataUtils";
import type { ShopifyProduct } from "@/lib/shopify";
import type { RegionGroup } from "@/types/product";
import { Header } from "@/components/Header";
import { Loader2 } from "lucide-react";

export default function RegionProducts() {
  const { regionKey } = useParams<{ regionKey: string }>();
  const navigate = useNavigate();
  
  // Use the collection handle directly from URL (no transformation needed)
  const collectionHandle = regionKey || '';
  
  const { products, collectionTitle, hasNextPage, isLoading, isFetchingMore, isError, fetchMore } = useCollectionProducts(collectionHandle, 50);
  
  const [regionData, setRegionData] = useState<RegionGroup | null>(null);
  const [unlimitedProducts, setUnlimitedProducts] = useState<ShopifyProduct[]>([]);
  const [dataOnlyProducts, setDataOnlyProducts] = useState<ShopifyProduct[]>([]);
  const [fullPackageProducts, setFullPackageProducts] = useState<ShopifyProduct[]>([]);
  const [multiRegionProducts, setMultiRegionProducts] = useState<ShopifyProduct[]>([]);

  useEffect(() => {
    if (!regionKey || !products || products.length === 0) return;
    
    console.log('📦 Products loaded from collection:', products.length);
    
    // Categorize products into single-region and multi-region
    const unlimited: ShopifyProduct[] = [];
    const dataOnly: ShopifyProduct[] = [];
    const fullPackage: ShopifyProduct[] = [];
    const multiRegion: ShopifyProduct[] = [];
    
    products.forEach(product => {
      const regionCodes = getRegionCodes(product);
      const coverage = getNetworkCoverage(product);
      const countryCount = regionCodes.length > 0 ? regionCodes.length : coverage.length;
      
      // Multi-region: has 2 or more countries
      if (countryCount > 1) {
        multiRegion.push(product);
      } else {
        // Single-region: categorize by type
        const type = categorizeProductType(product);
        if (type === 'unlimited') unlimited.push(product);
        else if (type === 'calling-sms-data') fullPackage.push(product);
        else dataOnly.push(product);
      }
    });
    
    setUnlimitedProducts(unlimited);
    setDataOnlyProducts(dataOnly);
    setFullPackageProducts(fullPackage);
    setMultiRegionProducts(multiRegion);
    
    // Set region data
    if (products.length > 0) {
      const firstProduct = products[0];
      const minPrice = Math.min(...products.map(p => parseFloat(p.node.priceRange.minVariantPrice.amount) * 100));
      
      setRegionData({
        regionKey,
        displayName: collectionTitle ? parseCollectionTitle(collectionTitle) : regionKey,
        primaryFlag: regionKey.toUpperCase().substring(0, 2),
        regionCodes: [regionKey],
        coverage: [],
        products: products as any,
        productCount: products.length,
        minPrice,
        isMultiRegion: false,
        countryCount: 1,
      });
    }
  }, [regionKey, products]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <div className="container flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <div className="container py-16 text-center">
          <h1 className="text-2xl font-bold mb-4">Collection not found</h1>
          <Button onClick={() => navigate('/')}>Back to destinations</Button>
        </div>
      </div>
    );
  }

  if (!isLoading && products?.length === 0) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <div className="container py-16 text-center">
          <h1 className="text-2xl font-bold mb-4">No products in this collection yet</h1>
          <Button onClick={() => navigate('/')}>Back to destinations</Button>
        </div>
      </div>
    );
  }

  // Don't render until regionData is set
  if (!regionData) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <div className="container flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="border-b bg-background">
        <div className="container py-4">
          <Button variant="ghost" onClick={() => navigate('/')}>
            ← Back to destinations
          </Button>
        </div>
      </div>
      
      <div className="container py-8">
        <div className="flex items-center gap-4 mb-4">
          <div>
            <h1 className="text-3xl md:text-4xl font-bold">
              {regionData.displayName}
            </h1>
            <p className="text-muted-foreground">
              Stay connected in {regionData.displayName} with affordable eSIM data plans
            </p>
          </div>
        </div>
      </div>
      
      {unlimitedProducts.length > 0 && (
        <section className="container py-8">
          <h2 className="text-2xl font-bold mb-2">Unlimited Package</h2>
          <p className="text-muted-foreground mb-6">
            Enjoy unlimited data and pay flexibly by day
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {unlimitedProducts.map((product, index) => (
              <ProductCard 
                key={product.node.id} 
                product={product}
                variant={index % 2 === 0 ? 'default' : 'accent'}
              />
            ))}
          </div>
        </section>
      )}
      
      {dataOnlyProducts.length > 0 && (
        <section className="container py-8">
          <h2 className="text-2xl font-bold mb-2">Data-only package</h2>
          <p className="text-muted-foreground mb-6">
            Choose from flexible data plans for your travel needs
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {dataOnlyProducts.map((product, index) => (
              <ProductCard 
                key={product.node.id} 
                product={product}
                variant={index % 2 === 0 ? 'default' : 'accent'}
              />
            ))}
          </div>
        </section>
      )}
      
      {fullPackageProducts.length > 0 && (
        <section className="container py-8">
          <h2 className="text-2xl font-bold mb-2">Package with calling, sms and data</h2>
          <p className="text-muted-foreground mb-6">
            Complete communication solution with voice, text, and data
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {fullPackageProducts.map((product, index) => (
              <ProductCard 
                key={product.node.id} 
                product={product}
                variant={index % 2 === 0 ? 'default' : 'accent'}
              />
            ))}
          </div>
        </section>
      )}
      
      {regionData && multiRegionProducts.length > 0 && (
        <section className="container py-8">
          <h2 className="text-2xl font-bold mb-2">
            Regional Packages including {regionData.displayName}
          </h2>
          <p className="text-muted-foreground mb-6">
            Multi-country plans that cover {regionData.displayName} and neighboring regions
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {multiRegionProducts.map((product, index) => (
              <ProductCard 
                key={product.node.id} 
                product={product}
                variant={index % 2 === 0 ? 'default' : 'accent'}
              />
            ))}
          </div>
        </section>
      )}
      
      {hasNextPage && (
        <div className="container py-8 text-center">
          <Button 
            onClick={fetchMore}
            disabled={isFetchingMore}
            size="lg"
            variant="outline"
          >
            {isFetchingMore ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Loading more...
              </>
            ) : (
              'Load More Plans'
            )}
          </Button>
        </div>
      )}
    </div>
  );
}
