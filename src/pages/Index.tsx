import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CartDrawer } from "@/components/CartDrawer";
import { RegionCard } from "@/components/RegionCard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getProducts, groupProductsByRegion } from "@/lib/productDataUtils";
import type { RegionGroup } from "@/types/product";
import { useAuth } from "@/hooks/useAuth";
import { User, Search } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import roamLogo from "@/assets/roam-logo.png";
import heroImage from "@/assets/hero-image.png";

const Index = () => {
  const [regions, setRegions] = useState<RegionGroup[]>([]);
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const products = getProducts();
    const grouped = groupProductsByRegion(products);
    setRegions(grouped);
  }, []);

  const getMostPopular = () => regions.sort((a, b) => b.productCount - a.productCount).slice(0, 6);
  const getMultiRegion = () => regions.filter(r => r.isMultiRegion);
  const getSingleRegion = () => regions.filter(r => !r.isMultiRegion);

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-background border-b border-border">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src={roamLogo} alt="Roam" className="h-8 w-auto" />
            <span className="text-xl font-semibold text-foreground">Roam</span>
          </div>
          
          <div className="flex items-center gap-4">
            {user ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" className="relative h-10 w-10 rounded-full">
                    <Avatar>
                      <AvatarFallback className="bg-primary text-white">
                        <User className="h-5 w-5" />
                      </AvatarFallback>
                    </Avatar>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-56 bg-background z-50" align="end">
                  <DropdownMenuLabel>
                    <div className="flex flex-col space-y-1">
                      <p className="text-sm font-medium">My Account</p>
                      <p className="text-xs text-muted-foreground">{user.email}</p>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => navigate('/profile')}>
                    Profile
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate('/orders')}>
                    Orders
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => signOut()}>
                    Sign Out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Button onClick={() => navigate('/auth')} variant="outline">
                Sign In
              </Button>
            )}
            <CartDrawer />
          </div>
        </div>
      </header>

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

          <Tabs defaultValue="popular" className="w-full">
            <TabsList className="mb-8 bg-muted">
              <TabsTrigger value="popular">Most popular</TabsTrigger>
              <TabsTrigger value="multi">Multi-region</TabsTrigger>
              <TabsTrigger value="single">Single-region</TabsTrigger>
            </TabsList>
            
            <TabsContent value="popular" className="space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {getMostPopular().map((region, index) => (
                  <RegionCard 
                    key={region.regionKey} 
                    region={region}
                    variant={index % 2 === 0 ? 'default' : 'accent'}
                  />
                ))}
              </div>
              <div className="text-center">
                <Button variant="outline" size="lg" className="min-w-[200px]">
                  View All Destinations
                </Button>
              </div>
            </TabsContent>
            
            <TabsContent value="multi" className="space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {getMultiRegion().map((region, index) => (
                  <RegionCard 
                    key={region.regionKey} 
                    region={region}
                    variant={index % 2 === 0 ? 'default' : 'accent'}
                  />
                ))}
              </div>
              <div className="text-center">
                <Button variant="outline" size="lg" className="min-w-[200px]">
                  View All Destinations
                </Button>
              </div>
            </TabsContent>
            
            <TabsContent value="single" className="space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {getSingleRegion().map((region, index) => (
                  <RegionCard 
                    key={region.regionKey} 
                    region={region}
                    variant={index % 2 === 0 ? 'default' : 'accent'}
                  />
                ))}
              </div>
              <div className="text-center">
                <Button variant="outline" size="lg" className="min-w-[200px]">
                  View All Destinations
                </Button>
              </div>
            </TabsContent>
          </Tabs>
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
