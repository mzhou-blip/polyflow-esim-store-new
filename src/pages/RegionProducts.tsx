import { useParams, useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ProductCard } from "@/components/ProductCard";
import { getProducts, getProductsByRegionKey, categorizeProductType, getFlagUrl, getRegionDisplayName } from "@/lib/productDataUtils";
import type { Product, RegionGroup } from "@/types/product";
import { Header } from "@/components/Header";

export default function RegionProducts() {
  const { regionKey } = useParams<{ regionKey: string }>();
  const navigate = useNavigate();
  const [regionData, setRegionData] = useState<RegionGroup | null>(null);
  const [unlimitedProducts, setUnlimitedProducts] = useState<Product[]>([]);
  const [dataOnlyProducts, setDataOnlyProducts] = useState<Product[]>([]);
  const [fullPackageProducts, setFullPackageProducts] = useState<Product[]>([]);

  useEffect(() => {
    if (!regionKey) return;
    
    const allProducts = getProducts();
    const products = getProductsByRegionKey(regionKey, allProducts);
    
    if (products.length === 0) {
      navigate('/');
      return;
    }
    
    const firstProduct = products[0];
    const regionCodes = firstProduct.region.split(',');
    
    setRegionData({
      regionKey,
      displayName: getRegionDisplayName(regionCodes, firstProduct.locationNetworkList),
      primaryFlag: firstProduct.locationNetworkList[0]?.locationLogo || '',
      regionCodes,
      coverage: firstProduct.locationNetworkList,
      products,
      productCount: products.length,
      minPrice: Math.min(...products.map(p => p.price)),
      isMultiRegion: regionCodes.length > 1,
      countryCount: regionCodes.length
    });
    
    const unlimited: Product[] = [];
    const dataOnly: Product[] = [];
    const fullPackage: Product[] = [];
    
    products.forEach(product => {
      const type = categorizeProductType(product);
      if (type === 'unlimited') unlimited.push(product);
      else if (type === 'calling-sms-data') fullPackage.push(product);
      else dataOnly.push(product);
    });
    
    setUnlimitedProducts(unlimited);
    setDataOnlyProducts(dataOnly);
    setFullPackageProducts(fullPackage);
  }, [regionKey, navigate]);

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
          <img 
            src={getFlagUrl(regionData.regionCodes[0])} 
            alt={regionData.displayName}
            className="w-16 h-16 rounded-full object-cover"
          />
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
                key={product.code} 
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
                key={product.code} 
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
                key={product.code} 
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
