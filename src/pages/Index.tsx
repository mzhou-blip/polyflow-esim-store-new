import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Header } from "@/components/Header";
import { RegionCard } from "@/components/RegionCard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useShopifyProducts } from "@/hooks/useShopifyProducts";
import { groupProductsByRegion } from "@/lib/productDataUtils";
import type { RegionGroup } from "@/types/product";
import { Search, Loader2 } from "lucide-react";
import heroImage from "@/assets/hero-image.png";

const Index = () => {
  const { data: shopifyProducts, isLoading } = useShopifyProducts(250);
  const [regions, setRegions] = useState<RegionGroup[]>([]);
  const [activeTab, setActiveTab] = useState<string>("popular");

  useEffect(() => {
    if (shopifyProducts) {
      const grouped = groupProductsByRegion(shopifyProducts);
      setRegions(grouped);
    }
  }, [shopifyProducts]);

  const getMostPopular = () => regions.sort((a, b) => b.productCount - a.productCount).slice(0, 6);
  const getMultiRegion = () => regions.filter(r => r.isMultiRegion);
  const getSingleRegion = () => regions.filter(r => !r.isMultiRegion);

  return (
    <div className="min-h-screen bg-background">
      <Header />

      {/* Hero Section */}
      <section className="relative min-h-[600px] md:min-h-[700px] lg:min-h-[800px] overflow-hidden">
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
        
        <div className="relative container mx-auto px-4 py-16 md:py-24 lg:py-32 flex items-center min-h-[600px] md:min-h-[700px] lg:min-h-[800px]">
          <div className="max-w-xl lg:max-w-2xl">
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-extrabold text-foreground leading-[1.1] mb-6">
              Stay Connected on the Go with Roam eSIM
            </h1>
            
            <p className="text-base md:text-lg text-foreground/80 mb-8 max-w-lg leading-relaxed">
              Travel the world with eSIM by your side. The only eSIM that offers in-app activation, free global data and no roaming charges no matter where you are.
            </p>
            
            <div className="relative max-w-md">
              <div className="absolute left-4 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-primary flex items-center justify-center">
                <Search className="h-5 w-5 text-white" />
              </div>
              <Input
                type="text"
                placeholder="Where are you traveling?"
                className="pl-16 h-14 md:h-16 text-base md:text-lg rounded-full border-border bg-white shadow-xl"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Regions Section */}
      <section id="products" className="container mx-auto px-4 py-16">
        <div className="max-w-6xl mx-auto">
          <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-8">
            Choose your travel destination
          </h2>

          {isLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : regions.length === 0 ? (
            <div className="text-center py-16">
              <p className="text-muted-foreground text-lg">No products found</p>
              <p className="text-muted-foreground text-sm mt-2">
                Create products by telling me what you want
              </p>
            </div>
          ) : (
            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
              <TabsList className="mb-8 bg-muted">
                <TabsTrigger value="popular">Most popular</TabsTrigger>
                <TabsTrigger value="multi">Multi-region</TabsTrigger>
                <TabsTrigger value="single">Single-region</TabsTrigger>
                <TabsTrigger value="all">All Destinations</TabsTrigger>
              </TabsList>
              
              <TabsContent value="popular" className="space-y-8">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {getMostPopular().map((region, index) => (
                    <RegionCard 
                      key={region.regionKey} 
                      region={region}
                      variant={index % 2 === 0 ? 'default' : 'accent'}
                    />
                  ))}
                </div>
                <div className="text-center">
                  <Button 
                    variant="outline" 
                    size="lg" 
                    className="min-w-[200px]"
                    onClick={() => setActiveTab('all')}
                  >
                    View All Destinations
                  </Button>
                </div>
              </TabsContent>
              
              <TabsContent value="multi" className="space-y-8">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {getMultiRegion().map((region, index) => (
                    <RegionCard 
                      key={region.regionKey} 
                      region={region}
                      variant={index % 2 === 0 ? 'default' : 'accent'}
                    />
                  ))}
                </div>
                <div className="text-center">
                  <Button 
                    variant="outline" 
                    size="lg" 
                    className="min-w-[200px]"
                    onClick={() => setActiveTab('all')}
                  >
                    View All Destinations
                  </Button>
                </div>
              </TabsContent>
              
              <TabsContent value="single" className="space-y-8">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {getSingleRegion().map((region, index) => (
                    <RegionCard 
                      key={region.regionKey} 
                      region={region}
                      variant={index % 2 === 0 ? 'default' : 'accent'}
                    />
                  ))}
                </div>
                <div className="text-center">
                  <Button 
                    variant="outline" 
                    size="lg" 
                    className="min-w-[200px]"
                    onClick={() => setActiveTab('all')}
                  >
                    View All Destinations
                  </Button>
                </div>
              </TabsContent>
              
              <TabsContent value="all" className="space-y-8">
                <div className="text-sm text-muted-foreground mb-4">
                  Showing all {regions.length} destinations
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {regions.map((region, index) => (
                    <RegionCard 
                      key={region.regionKey} 
                      region={region}
                      variant={index % 2 === 0 ? 'default' : 'accent'}
                    />
                  ))}
                </div>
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
