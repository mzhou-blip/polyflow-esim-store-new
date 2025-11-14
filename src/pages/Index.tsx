import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Header } from "@/components/Header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useShopifyCollections, categorizeCollections } from "@/hooks/useShopifyCollections";
import { Card, CardContent } from "@/components/ui/card";
import { Search, Loader2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import heroImage from "@/assets/hero-image.png";

const Index = () => {
  const { data: collections, isLoading } = useShopifyCollections(250);
  const [expandedPopular, setExpandedPopular] = useState<boolean>(false);
  const navigate = useNavigate();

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

  if (!collections || collections.length === 0) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <div className="text-center py-16">
          <p className="text-muted-foreground text-lg">No destinations found</p>
        </div>
      </div>
    );
  }

  const { multiRegion, singleRegion } = categorizeCollections(collections);
  
  // Sort by min price (ascending)
  const allCollectionsSorted = [...collections].sort((a, b) => {
    const priceA = parseFloat(a.node.minPrice?.value || '999');
    const priceB = parseFloat(b.node.minPrice?.value || '999');
    return priceA - priceB;
  });

  const mostPopular = expandedPopular ? allCollectionsSorted : allCollectionsSorted.slice(0, 6);

  const renderCollectionCard = (collection: any) => (
    <Card 
      key={collection.node.handle}
      className="cursor-pointer hover:shadow-lg transition-shadow"
      onClick={() => navigate(`/collection/${collection.node.handle}`)}
    >
      <CardContent className="p-4">
        {collection.node.image && (
          <img 
            src={collection.node.image.url} 
            alt={collection.node.image.altText || collection.node.title}
            className="w-full h-48 object-cover rounded-md mb-4"
          />
        )}
        <h3 className="font-semibold text-lg mb-2">{collection.node.title}</h3>
        {collection.node.minPrice && (
          <p className="text-primary font-bold">From ${collection.node.minPrice.value}</p>
        )}
        {collection.node.bestNetwork && (
          <p className="text-sm text-muted-foreground">{collection.node.bestNetwork.value}</p>
        )}
      </CardContent>
    </Card>
  );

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
      {/* Collections Section */}
      <section id="products" className="container mx-auto px-4 py-16">
        <div className="max-w-6xl mx-auto">
          <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-8">
            Choose your travel destination
          </h2>

          <Tabs defaultValue="popular" className="w-full">
            <TabsList className="grid w-full max-w-md mx-auto grid-cols-3 mb-8">
              <TabsTrigger value="popular">Most popular</TabsTrigger>
              <TabsTrigger value="multi">Multi-region</TabsTrigger>
              <TabsTrigger value="single">Single-region</TabsTrigger>
            </TabsList>

            <TabsContent value="popular">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {mostPopular.map(renderCollectionCard)}
              </div>
              {!expandedPopular && allCollectionsSorted.length > 6 && (
                <div className="text-center mt-8">
                  <Button onClick={() => setExpandedPopular(true)}>
                    View All Destinations
                  </Button>
                </div>
              )}
            </TabsContent>

            <TabsContent value="multi">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {multiRegion.map(renderCollectionCard)}
              </div>
            </TabsContent>

            <TabsContent value="single">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {singleRegion.map(renderCollectionCard)}
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t py-8">
        <div className="container mx-auto px-4 text-center text-muted-foreground">
          <p>© 2024 Roam eSIM. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
};

export default Index;
