import { useParams, useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ProductCard } from "@/components/ProductCard";
import { useShopifyProducts } from "@/hooks/useShopifyProducts";
import { categorizeProductType, getFlagUrl, getRegionDisplayName, getRegionCodes, getNetworkCoverage, getPrimaryFlag, hasLargerCoverage, extractRegionNameFromTitle } from "@/lib/productDataUtils";
import type { ShopifyProduct } from "@/lib/shopify";
import type { RegionGroup } from "@/types/product";
import { Header } from "@/components/Header";
import { Loader2 } from "lucide-react";

/**
 * Filter products to find larger regional packages
 * Returns products that cover ALL regions of the current product AND more
 */
function findLargerRegionalPackages(
  allProducts: ShopifyProduct[],
  currentProducts: ShopifyProduct[],
  referenceProduct: ShopifyProduct
): ShopifyProduct[] {
  console.group('🔍 Finding Larger Regional Packages');
  console.log('Reference product:', referenceProduct.node.title);
  
  const refRegions = getRegionCodes(referenceProduct);
  const refCoverage = getNetworkCoverage(referenceProduct);
  console.log('Reference regions:', refRegions.length > 0 ? refRegions : refCoverage.map(c => c.locationCode));
  
  const result = allProducts.filter(p => {
    // Don't include products already shown
    if (currentProducts.includes(p)) return false;
    
    const hasLarger = hasLargerCoverage(p, referenceProduct);
    
    if (hasLarger) {
      const pRegions = getRegionCodes(p);
      const pCoverage = getNetworkCoverage(p);
      console.log(`  ✅ ${p.node.title} (${pRegions.length || pCoverage.length} regions)`);
    }
    
    return hasLarger;
  });
  
  console.log(`✅ Found ${result.length} larger coverage packages`);
  console.groupEnd();
  
  return result;
}

export default function RegionProducts() {
  const { regionKey } = useParams<{ regionKey: string }>();
  const navigate = useNavigate();
  const { data: shopifyProducts, isLoading } = useShopifyProducts(250);
  const [regionData, setRegionData] = useState<RegionGroup | null>(null);
  const [unlimitedProducts, setUnlimitedProducts] = useState<ShopifyProduct[]>([]);
  const [dataOnlyProducts, setDataOnlyProducts] = useState<ShopifyProduct[]>([]);
  const [fullPackageProducts, setFullPackageProducts] = useState<ShopifyProduct[]>([]);
  const [regionalPackages, setRegionalPackages] = useState<ShopifyProduct[]>([]);
  const [smallMultiRegionalPackages, setSmallMultiRegionalPackages] = useState<ShopifyProduct[]>([]);

  useEffect(() => {
    if (!regionKey || !shopifyProducts) return;
    
    console.log('🔍 Filtering products for region:', regionKey);
    console.log('📦 Total products available:', shopifyProducts.length);
    
    // ========== SPECIAL HANDLING FOR MULTI-REGION PRODUCTS ==========
    // Multi-region keys are identified by underscores (from extractRegionNameFromTitle)
    const knownMultiRegions = ['GLOBAL', 'AFRICA', 'ASIA', 'EUROPE', 'AMERICAS'];
    const isMultiRegionKey = knownMultiRegions.some(k => regionKey?.startsWith(k)) || regionKey?.includes('_');
    
    if (isMultiRegionKey) {
      console.log('🌍 Multi-region key detected:', regionKey);
      
      // Filter products by matching extracted region names
      const matchingProducts = shopifyProducts.filter(p => {
        return extractRegionNameFromTitle(p.node.title) === regionKey;
      });
      
      console.log('✅ Matching products found:', matchingProducts.length);
      
      if (matchingProducts.length === 0) {
        console.warn('❌ No products found for', regionKey);
        navigate('/');
        return;
      }
      
      // Categorize these products into unlimited/data-only/full-package
      const unlimited: ShopifyProduct[] = [];
      const dataOnly: ShopifyProduct[] = [];
      const fullPackage: ShopifyProduct[] = [];
      
      matchingProducts.forEach(product => {
        const type = categorizeProductType(product);
        if (type === 'unlimited') unlimited.push(product);
        else if (type === 'calling-sms-data') fullPackage.push(product);
        else dataOnly.push(product);
      });
      
      // Set region data
      const firstProduct = matchingProducts[0];
      const regionCodes = getRegionCodes(firstProduct);
      const coverage = getNetworkCoverage(firstProduct);
      
      setRegionData({
        regionKey,
        displayName: getRegionDisplayName(firstProduct),
        primaryFlag: getPrimaryFlag(firstProduct),
        regionCodes,
        coverage,
        products: matchingProducts as any,
        productCount: matchingProducts.length,
        minPrice: Math.min(...matchingProducts.map(p => parseFloat(p.node.priceRange.minVariantPrice.amount) * 100)),
        isMultiRegion: true,
        countryCount: coverage.length
      });
      
      setUnlimitedProducts(unlimited);
      setDataOnlyProducts(dataOnly);
      setFullPackageProducts(fullPackage);
      
      // Find larger regional packages using coverage-based filtering
      const largerPackages = findLargerRegionalPackages(
        shopifyProducts,
        matchingProducts,
        firstProduct
      );
      
      setRegionalPackages(largerPackages);
      
      return; // Exit early, skip the single-country logic
    }
    
    // ========== CONTINUE WITH THREE-TIER LOGIC FOR SINGLE REGIONS ==========
    
    // TIER 1: Filter SINGLE-REGION products only (for primary sections)
    const primaryProducts = shopifyProducts.filter(p => {
      const tags = p.node.tags || [];
      const hasCountryTag = tags.includes(`country:${regionKey}`);
      
      if (!hasCountryTag) {
        const regionCodes = getRegionCodes(p);
        return regionCodes.length === 1 && regionCodes[0] === regionKey;
      }
      
      return hasCountryTag;
    });
    
    // TIER 2: Filter SMALL MULTI-REGION products (2-9 countries including this region)
    const smallMultiRegionProducts = shopifyProducts.filter(p => {
      // Skip if already in primary
      if (primaryProducts.includes(p)) return false;
      
      const regionCodes = getRegionCodes(p);
      const includesRegion = regionCodes.includes(regionKey);
      const isSmallMulti = regionCodes.length >= 2 && regionCodes.length <= 9;
      
      return includesRegion && isSmallMulti;
    });
    
    // TIER 3: Filter LARGE MULTI-REGION products (10+ countries including this region)
    const largeMultiRegionProducts = shopifyProducts.filter(p => {
      // Skip if already shown
      if (primaryProducts.includes(p) || smallMultiRegionProducts.includes(p)) return false;
      
      const regionCodes = getRegionCodes(p);
      const includesRegion = regionCodes.includes(regionKey);
      const isLargeMulti = regionCodes.length >= 10;
      
      return includesRegion && isLargeMulti;
    });
    
    console.log('✅ Primary (single-region) products:', primaryProducts.length);
    console.log('✅ Small multi-region products:', smallMultiRegionProducts.length);
    console.log('✅ Large multi-region products:', largeMultiRegionProducts.length);
    
    if (primaryProducts.length === 0 && smallMultiRegionProducts.length === 0 && largeMultiRegionProducts.length === 0) {
      navigate('/');
      return;
    }
    
    const firstProduct = primaryProducts[0] || smallMultiRegionProducts[0] || largeMultiRegionProducts[0];
    const regionCodes = [regionKey]; // Single region always
    const coverage = getNetworkCoverage(firstProduct);
    
    setRegionData({
      regionKey,
      displayName: getRegionDisplayName(firstProduct),
      primaryFlag: getFlagUrl(regionKey),
      regionCodes,
      coverage: coverage.filter(c => c.locationCode.toUpperCase() === regionKey),
      products: [...primaryProducts, ...smallMultiRegionProducts, ...largeMultiRegionProducts] as any,
      productCount: primaryProducts.length + smallMultiRegionProducts.length + largeMultiRegionProducts.length,
      minPrice: Math.min(
        ...primaryProducts.map(p => parseFloat(p.node.priceRange.minVariantPrice.amount) * 100),
        ...smallMultiRegionProducts.map(p => parseFloat(p.node.priceRange.minVariantPrice.amount) * 100),
        ...largeMultiRegionProducts.map(p => parseFloat(p.node.priceRange.minVariantPrice.amount) * 100)
      ),
      isMultiRegion: false,
      countryCount: 1
    });
    
    // Categorize PRIMARY (single-region) products only
    const primaryUnlimited: ShopifyProduct[] = [];
    const primaryDataOnly: ShopifyProduct[] = [];
    const primaryFullPackage: ShopifyProduct[] = [];
    
    primaryProducts.forEach(product => {
      const type = categorizeProductType(product);
      if (type === 'unlimited') primaryUnlimited.push(product);
      else if (type === 'calling-sms-data') primaryFullPackage.push(product);
      else primaryDataOnly.push(product);
    });
    
    setUnlimitedProducts(primaryUnlimited);
    setDataOnlyProducts(primaryDataOnly);
    setFullPackageProducts(primaryFullPackage);
    
    // Set small multi-region packages (2-9 countries)
    setSmallMultiRegionalPackages(smallMultiRegionProducts);
    
    // Set large multi-region packages (10+ countries)
    setRegionalPackages(largeMultiRegionProducts);
    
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
      
      {smallMultiRegionalPackages.length > 0 && (
        <section className="container py-8 bg-secondary/10">
          <div className="mb-6">
            <h2 className="text-2xl font-bold mb-2">
              Regional Packages Including {regionData.displayName}
            </h2>
            <p className="text-muted-foreground">
              Multi-country packages (2-9 countries) that include {regionData.displayName}
            </p>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {smallMultiRegionalPackages.map((product) => (
              <ProductCard 
                key={product.node.id} 
                product={product}
                variant="default"
              />
            ))}
          </div>
        </section>
      )}
      
      {regionalPackages.length > 0 && (
        <section className="container py-8 bg-accent/10">
          <div className="mb-6">
            <h2 className="text-2xl font-bold mb-2">
              Larger Regional Packages Available in {regionData.displayName}
            </h2>
            <p className="text-muted-foreground">
              Multi-country packages (10+ countries) that include {regionData.displayName} coverage
            </p>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {regionalPackages.map((product) => (
              <ProductCard 
                key={product.node.id} 
                product={product}
                variant="accent"
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
