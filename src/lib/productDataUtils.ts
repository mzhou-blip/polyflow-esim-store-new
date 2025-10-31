import type { ShopifyProduct } from '@/lib/shopify';
import type { RegionGroup, LocationNetwork } from '@/types/product';

// Parse network coverage from Shopify metafield
export function getNetworkCoverage(product: ShopifyProduct): LocationNetwork[] {
  const coverageJson = product.node.networkCoverage?.value;
  if (!coverageJson) return [];
  
  try {
    return JSON.parse(coverageJson);
  } catch {
    return [];
  }
}

// Get data amount in bytes
export function getDataBytes(product: ShopifyProduct): number {
  const bytes = product.node.dataBytes?.value;
  return bytes ? parseInt(bytes) : 0;
}

// Get duration
export function getDuration(product: ShopifyProduct): { amount: number; unit: string } {
  return {
    amount: parseInt(product.node.durationAmount?.value || '0'),
    unit: product.node.durationUnit?.value || 'DAY'
  };
}

// Get region codes array
export function getRegionCodes(product: ShopifyProduct): string[] {
  const codes = product.node.regionCodes?.value;
  return codes ? codes.split(',') : [];
}

// Get flag URLs from metafield
export function getFlagUrls(product: ShopifyProduct): string[] {
  // Extract from network coverage data
  const coverage = getNetworkCoverage(product);
  
  if (coverage.length > 0) {
    return coverage.map(location => {
      const code = location.locationCode.toLowerCase();
      return `https://flagcdn.com/w80/${code}.png`;
    });
  }

  // Fallback: generate from region codes if no coverage
  const regionCodes = getRegionCodes(product);
  return regionCodes.map(code => getFlagUrl(code));
}

// Get primary flag (first one)
export function getPrimaryFlag(product: ShopifyProduct): string {
  const flags = getFlagUrls(product);
  return flags[0] || '';
}

// Get region display name
export function getRegionDisplayName(product: ShopifyProduct): string {
  const regionCodes = getRegionCodes(product);
  const coverage = getNetworkCoverage(product);
  
  // If no region codes, use product title
  if (regionCodes.length === 0) {
    return product.node.title;
  }
  
  if (regionCodes.length === 1 && coverage.length === 1) {
    return coverage[0].locationName;
  }
  
  const primaryLocation = coverage[0]?.locationName || '';
  
  if (regionCodes.length > 10) {
    const continentMap: Record<string, string> = {
      'BF': 'Africa',
      'CN': 'Asia',
      'DE': 'Europe',
      'US': 'Americas'
    };
    const continent = continentMap[regionCodes[0]] || 'Global';
    return `${continent} (${regionCodes.length} countries)`;
  }
  
  if (primaryLocation) {
    return `${primaryLocation} + ${regionCodes.length - 1} more`;
  }
  
  // Fallback: use product title
  return product.node.title;
}

// Get best network type from coverage
export function getBestNetworkType(product: ShopifyProduct): string {
  // Extract from network coverage data
  const coverage = getNetworkCoverage(product);
  if (coverage.length === 0) return 'N/A';

  // Check for 5G, 4G, 3G in order of preference
  const allNetworkTypes = coverage.flatMap(loc => 
    loc.operatorList.map(op => op.networkType)
  );

  if (allNetworkTypes.includes('5G')) return '5G';
  if (allNetworkTypes.includes('4G')) return '4G';
  if (allNetworkTypes.includes('3G')) return '3G';
  
  return 'N/A';
}

// Group products by region
export function groupProductsByRegion(products: ShopifyProduct[]): RegionGroup[] {
  console.group('🗺️ Grouping Products by Region');
  const regionMap = new Map<string, RegionGroup>();
  
  products.forEach((product, index) => {
    const tags = product.node.tags || [];
    const regionCodes = getRegionCodes(product);
    const coverage = getNetworkCoverage(product);
    
    // PRIORITY 1: Use tags for classification (most reliable)
    const isMultiRegionByTag = tags.includes('region:multi');
    const isSingleRegionByTag = tags.includes('region:single');
    
    // Extract country tags for grouping
    const countryTags = tags.filter(t => t.startsWith('country:')).map(t => t.replace('country:', ''));
    
    // Determine if multi-region
    let isMultiRegion = false;
    if (tags.length > 0 && (isMultiRegionByTag || isSingleRegionByTag)) {
      isMultiRegion = isMultiRegionByTag;
    } else {
      // Fallback: check by product title or region codes
      const title = product.node.title.toUpperCase();
      if (title.includes('GLOBAL') || title.includes('AFRICA') || title.includes('ASIA') || title.includes('EUROPE')) {
        isMultiRegion = true;
      } else {
        isMultiRegion = regionCodes.length > 1 || coverage.length > 1;
      }
    }
    
    // Determine region key (used for grouping and navigation)
    let regionKey: string;
    if (countryTags.length > 0) {
      // Use the country tag as the region key
      regionKey = countryTags[0];
    } else {
      // Fallback: derive from product title or region codes
      const title = product.node.title.toUpperCase();
      if (title.includes('GLOBAL')) {
        regionKey = 'GLOBAL';
      } else if (title.includes('AFRICA')) {
        regionKey = 'AFRICA';
      } else if (title.includes('ASIA')) {
        regionKey = 'ASIA';
      } else if (title.includes('EUROPE')) {
        regionKey = 'EUROPE';
      } else if (regionCodes.length > 0) {
        regionKey = regionCodes[0];
      } else {
        regionKey = 'UNKNOWN';
      }
    }
    
    if (index < 3) {
      console.group(`🔄 Processing: ${product.node.title}`);
      console.log('Region Key:', regionKey);
      console.log('Multi-region:', isMultiRegion);
      console.log('Tags:', tags.join(', '));
      console.log('Region Codes:', regionCodes.join(', '));
      console.groupEnd();
    }
    
    if (!regionMap.has(regionKey)) {
      const price = parseFloat(product.node.priceRange.minVariantPrice.amount) * 100;
      const primaryFlag = regionCodes.length > 0 ? getPrimaryFlag(product) : '';
      
      regionMap.set(regionKey, {
        regionKey,
        displayName: getRegionDisplayName(product),
        primaryFlag,
        regionCodes: regionCodes.length > 0 ? regionCodes : [regionKey],
        coverage,
        products: [] as any[],
        productCount: 0,
        minPrice: price,
        isMultiRegion,
        countryCount: isMultiRegion ? coverage.length : 1
      });
    }
    
    const region = regionMap.get(regionKey)!;
    region.products.push(product as any);
    region.productCount++;
    
    const price = parseFloat(product.node.priceRange.minVariantPrice.amount) * 100;
    region.minPrice = Math.min(region.minPrice, price);
  });
  
  const regions = Array.from(regionMap.values());
  console.log(`✅ Created ${regions.length} region groups`);
  console.groupEnd();
  
  return regions;
}

// Categorize product type
export function categorizeProductType(product: ShopifyProduct): 'unlimited' | 'data-only' | 'calling-sms-data' {
  const name = product.node.title.toLowerCase();
  const duration = getDuration(product);
  
  if (name.includes('unlimited') || duration.amount === 1) {
    return 'unlimited';
  }
  
  if (name.includes('calling') || name.includes('sms') || name.includes('voice')) {
    return 'calling-sms-data';
  }
  
  return 'data-only';
}

// Utility functions
export function formatPrice(priceInCents: number): string {
  return (priceInCents / 100).toFixed(2);
}

export function formatDataSize(bytes: number): string {
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) {
    return `${gb.toFixed(0)} GB`;
  }
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(0)} MB`;
}

export function formatDuration(duration: { amount: number; unit: string }): string {
  const unit = duration.unit === 'DAY' ? 'Day' : duration.unit;
  return `${duration.amount} ${unit}${duration.amount > 1 ? 's' : ''}`;
}

export function getFlagUrl(locationCode: string | undefined): string {
  if (!locationCode) return '';
  return `https://flagcdn.com/w80/${locationCode.toLowerCase()}.png`;
}
