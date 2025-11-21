import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Header } from "@/components/Header";
import { RegionCard } from "@/components/RegionCard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useShopifyCollections } from "@/hooks/useShopifyCollections";
import type { RegionGroup } from "@/types/product";
import { Search, Loader2 } from "lucide-react";
import heroImage from "@/assets/hero-image.png";
import type { ShopifyCollection } from "@/lib/shopify";
import { parseCollectionName } from "@/lib/productDataUtils";

const Index = () => {
  const { data: shopifyCollections, isLoading, isError } = useShopifyCollections(250);
  const [regions, setRegions] = useState<RegionGroup[]>([]);
  const [expandedPopular, setExpandedPopular] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Map collections to RegionGroup format
  const mapCollectionsToRegions = (collections: ShopifyCollection[]): RegionGroup[] => {
    return collections.map(collection => {
      const title = collection.node.title;
      const displayName = parseCollectionName(title);
      const regionKey = collection.node.handle.replace('-esims', '').replace('-esim', '');
      
      // Determine if multi-region based on keywords
      const multiRegionKeywords = ['global', 'europe', 'asia', 'africa', 'americas', 'oceania', 
                                    'middle east', 'caribbean', 'central america', 'north america', 'south america'];
      const isMultiRegion = multiRegionKeywords.some(keyword => 
        displayName.toLowerCase().includes(keyword)
      );
      
      // Parse min price - metafield stores dollars, we need cents for formatPrice
      const minPrice = collection.node.minPrice?.value 
        ? Math.round(parseFloat(collection.node.minPrice.value) * 100)
        : 0;
      
      // Get best network - trim whitespace and default to 5G if not specified
      const bestNetwork = collection.node.bestNetwork?.value?.trim() || '5G';
      
      // Get primary flag - for multi-region use globe, for single use country code
      const primaryFlag = isMultiRegion ? '🌍' : regionKey.toUpperCase().substring(0, 2);
      
      return {
        regionKey,
        displayName,
        primaryFlag,
        regionCodes: [regionKey],
        coverage: [],
        products: [], // Collections don't need to store products for home page
        minPrice,
        isMultiRegion,
        countryCount: isMultiRegion ? 10 : 1, // Simplified logic
        image: collection.node.image?.url,
        bestNetwork,
        handle: collection.node.handle,
      };
    });
  };

  useEffect(() => {
    if (shopifyCollections) {
      const mappedRegions = mapCollectionsToRegions(shopifyCollections);
      setRegions(mappedRegions);
    }
  }, [shopifyCollections]);

  // Filter regions based on search query
  const filterRegionsBySearch = (regionList: RegionGroup[]): RegionGroup[] => {
    if (!searchQuery.trim()) {
      return regionList;
    }
    
    const query = searchQuery.toLowerCase().trim();
    
    return regionList.filter(region => {
      // Search in display name
      if (region.displayName.toLowerCase().includes(query)) {
        return true;
      }
      
      // Search in region key (e.g., "us", "uk")
      if (region.regionKey.toLowerCase().includes(query)) {
        return true;
      }
      
      // Search in handle (e.g., "united-states-esim")
      if (region.handle?.toLowerCase().includes(query)) {
        return true;
      }
      
      return false;
    });
  };

  const getMostPopular = () => {
    const sorted = [...regions].sort((a, b) => (b.productCount ?? 0) - (a.productCount ?? 0));
    const filtered = filterRegionsBySearch(sorted);
    return expandedPopular ? filtered : filtered.slice(0, 16);
  };
  
  const getMultiRegion = () => {
    const multiRegion = regions.filter(r => r.isMultiRegion);
    return filterRegionsBySearch(multiRegion);
  };
  
  const getSingleRegion = () => {
    const singleRegion = regions.filter(r => !r.isMultiRegion);
    return filterRegionsBySearch(singleRegion);
  };

  return (
    <div className="min-h-screen bg-background">
      <Header />

      {/* Hero Section */}
      <section className="relative min-h-[400px] md:min-h-[500px] lg:min-h-[550px] overflow-hidden">
        <div 
          className="absolute inset-0 bg-cover bg-center bg-no-repeat"
          style={{ backgroundImage: `url(${heroImage})` }}
        />
        
        <div 
          className="absolute inset-0"
          style={{
            background: 'linear-gradient(to right, rgba(245,243,255,0.98) 0%, rgba(245,243,255,0.95) 35%, rgba(245,243,255,0.7) 50%, transparent 70%)'
          }}
        />
        
        <div className="relative container mx-auto px-4 py-12 md:py-16 lg:py-20 flex flex-col items-center justify-center min-h-[400px] md:min-h-[500px] lg:min-h-[550px]">
          <div className="text-center max-w-2xl mx-auto">
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-extrabold text-foreground leading-[1.1] mb-6">
              Stay Connected on the Go with Roam eSIM
            </h1>
            
            <p className="text-base md:text-lg text-foreground/80 mb-0 leading-relaxed">
              Travel the world with eSIM by your side. The only eSIM that offers in-app activation, free global data and no roaming charges no matter where you are.
            </p>
          </div>
          
          <div className="relative max-w-2xl w-full mx-auto mt-12">
            <div className="absolute left-4 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-primary flex items-center justify-center">
              <Search className="h-5 w-5 text-white" />
            </div>
            <Input
              type="text"
              placeholder="Where are you traveling?"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-16 pr-12 h-14 md:h-16 text-base md:text-lg rounded-full border-border bg-white shadow-xl"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Clear search"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Regions Section */}
      <section id="products" className="container mx-auto px-4 py-16">
        <div className="max-w-6xl mx-auto">
          <div className="flex justify-center mb-4">
            <span className="inline-block px-4 py-2 bg-muted text-muted-foreground text-sm font-medium rounded-full">
              Pick a mobile data plan for your trip
            </span>
          </div>
          
          <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-8 text-center">
            Choose your travel destination
          </h2>

          {isLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : isError ? (
            <div className="text-center py-16">
              <p className="text-destructive text-lg">Failed to load collections</p>
              <p className="text-muted-foreground text-sm mt-2">
                Please refresh the page or try again later
              </p>
            </div>
          ) : regions.length === 0 ? (
            <div className="text-center py-16">
              <p className="text-muted-foreground text-lg">No products found</p>
              <p className="text-muted-foreground text-sm mt-2">
                Create products by telling me what you want
              </p>
            </div>
          ) : (
            <Tabs defaultValue="popular" className="w-full">
              <div className="flex justify-center mb-8">
                <TabsList className="bg-muted">
                  <TabsTrigger value="popular">Most popular</TabsTrigger>
                  <TabsTrigger value="multi">Multi-region</TabsTrigger>
                  <TabsTrigger value="single">Single-region</TabsTrigger>
                </TabsList>
              </div>
              
              <TabsContent value="popular" className="space-y-8">
                {getMostPopular().length === 0 ? (
                  <div className="text-center py-8">
                    <p className="text-muted-foreground">
                      No regions found for "{searchQuery}". Try a different search term.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {getMostPopular().map((region, index) => (
                      <RegionCard 
                        key={region.regionKey} 
                        region={region}
                        variant={index % 2 === 0 ? 'default' : 'accent'}
                      />
                    ))}
                  </div>
                )}
                {!expandedPopular && (
                  <div className="text-center">
                    <Button 
                      variant="outline" 
                      size="lg" 
                      className="min-w-[200px]"
                      onClick={() => setExpandedPopular(true)}
                    >
                      View All Destinations
                    </Button>
                  </div>
                )}
              </TabsContent>
              
              <TabsContent value="multi" className="space-y-8">
                {getMultiRegion().length === 0 ? (
                  <div className="text-center py-8">
                    <p className="text-muted-foreground">
                      No multi-region plans found for "{searchQuery}". Try a different search term.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {getMultiRegion().map((region, index) => (
                      <RegionCard 
                        key={region.regionKey} 
                        region={region}
                        variant={index % 2 === 0 ? 'default' : 'accent'}
                      />
                    ))}
                  </div>
                )}
              </TabsContent>
              
              <TabsContent value="single" className="space-y-8">
                {getSingleRegion().length === 0 ? (
                  <div className="text-center py-8">
                    <p className="text-muted-foreground">
                      No single-region plans found for "{searchQuery}". Try a different search term.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {getSingleRegion().map((region, index) => (
                      <RegionCard 
                        key={region.regionKey} 
                        region={region}
                        variant={index % 2 === 0 ? 'default' : 'accent'}
                      />
                    ))}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          )}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t mt-20">
        <div className="container mx-auto px-4 py-8 text-center text-muted-foreground">
          <p>© 2024 Roam. Stay connected anywhere in the world.</p>
        </div>
      </footer>
    </div>
  );
};

export default Index;
