import { useParams, useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ProductCard } from "@/components/ProductCard";
import { useShopifyProducts } from "@/hooks/useShopifyProducts";
import { categorizeProductType, getFlagUrl, getRegionDisplayName, getRegionCodes, getNetworkCoverage } from "@/lib/productDataUtils";
import type { ShopifyProduct } from "@/lib/shopify";
import type { RegionGroup } from "@/types/product";
import { Header } from "@/components/Header";
import { Loader2 } from "lucide-react";

export default function RegionProducts() {
  const { regionKey } = useParams<{ regionKey: string }>();
  const navigate = useNavigate();
  const { data: shopifyProducts, isLoading } = useShopifyProducts(250);
  const [regionData, setRegionData] = useState<RegionGroup | null>(null);
  const [unlimitedProducts, setUnlimitedProducts] = useState<ShopifyProduct[]>([]);
  const [dataOnlyProducts, setDataOnlyProducts] = useState<ShopifyProduct[]>([]);
  const [fullPackageProducts, setFullPackageProducts] = useState<ShopifyProduct[]>([]);

  useEffect(() => {
    if (!regionKey || !shopifyProducts) return;
    
    // Filter products by region key (from SKU or roamCode)
    const regionProducts = shopifyProducts.filter(p => {
      const roamCode = p.node.roamCode?.value || p.node.variants.edges[0]?.node.sku || '';
      return roamCode.startsWith(regionKey + '-');
    });
    
    if (regionProducts.length === 0) {
      navigate('/');
      return;
    }
    
    const firstProduct = regionProducts[0];
    const regionCodes = getRegionCodes(firstProduct);
    const coverage = getNetworkCoverage(firstProduct);
    
    setRegionData({
      regionKey,
      displayName: getRegionDisplayName(firstProduct),
      primaryFlag: getFlagUrl(regionCodes[0]),
      regionCodes,
      coverage,
      products: regionProducts as any,
      productCount: regionProducts.length,
      minPrice: Math.min(...regionProducts.map(p => parseFloat(p.node.priceRange.minVariantPrice.amount) * 100)),
      isMultiRegion: regionCodes.length > 1,
      countryCount: regionCodes.length
    });
    
    const unlimited: ShopifyProduct[] = [];
    const dataOnly: ShopifyProduct[] = [];
    const fullPackage: ShopifyProduct[] = [];
    
    regionProducts.forEach(product => {
      const type = categorizeProductType(product);
      if (type === 'unlimited') unlimited.push(product);
      else if (type === 'calling-sms-data') fullPackage.push(product);
      else dataOnly.push(product);
    });
    
    setUnlimitedProducts(unlimited);
    setDataOnlyProducts(dataOnly);
    setFullPackageProducts(fullPackage);
  }, [regionKey, shopifyProducts, navigate]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!regionData) return null;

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
          {regionData.primaryFlag && (
            <img 
              src={regionData.primaryFlag} 
              alt={regionData.displayName}
              className="w-16 h-16 rounded-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          )}
          <div>
            <h1 className="text-3xl md:text-4xl font-bold">
              {regionData.displayName} eSIM Plans
            </h1>
            <p className="text-muted-foreground">
              Stay connected in {regionData.displayName} with affordable eSIM data plans
            </p>
          </div>
        </div>
        
        {regionData.isMultiRegion && (
          <div className="flex flex-wrap gap-2">
            {regionData.coverage.slice(0, 10).map(location => (
              <Badge key={location.locationCode} variant="secondary" className="gap-1">
                <img src={getFlagUrl(location.locationCode)} className="w-4 h-4" alt="" />
                {location.locationName}
              </Badge>
            ))}
            {regionData.coverage.length > 10 && (
              <Badge variant="secondary">
                +{regionData.coverage.length - 10} more
              </Badge>
            )}
          </div>
        )}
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
    </div>
  );
}
