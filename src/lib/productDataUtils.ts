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

// Extract region name from product title (everything before data amount)
export function extractRegionNameFromTitle(title: string): string {
  // Split at data amount pattern like "1GB", "5GB", "20GB"
  const beforeDataAmount = title.split(/\s+\d+[GM]B/i)[0].trim();
  
  if (!beforeDataAmount) return 'UNKNOWN';
  
  // Normalize to URL-safe key
  return beforeDataAmount
    .toUpperCase()
    .replace(/[()]/g, '') // Remove parentheses
    .replace(/[^A-Z0-9]/g, '_') // Replace special chars with underscore
    .replace(/_+/g, '_') // Collapse multiple underscores
    .replace(/^_|_$/g, ''); // Remove leading/trailing underscores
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
    
    if (isMultiRegion) {
      // For multi-region products, extract region name from title
      regionKey = extractRegionNameFromTitle(product.node.title);
      
      // Better fallback logic
      if (!regionKey || regionKey === 'UNKNOWN') {
        if (regionCodes.length > 0) {
          // Create stable key from first 3 sorted codes
          regionKey = regionCodes.slice(0, 3).sort().join('_');
        } else if (coverage.length > 0) {
          // Use coverage location codes
          regionKey = coverage.slice(0, 3).map(c => c.locationCode.toUpperCase()).sort().join('_');
        } else {
          // Last resort: first word of title
          regionKey = product.node.title.split(/\s+/)[0].toUpperCase().replace(/[^A-Z0-9]/g, '');
        }
      }
    } else {
      // For single-region products, prioritize country tags
      if (countryTags.length > 0) {
        regionKey = countryTags[0];
      } else if (regionCodes.length > 0) {
        regionKey = regionCodes[0];
      } else if (coverage.length > 0) {
        regionKey = coverage[0].locationCode.toUpperCase();
      } else {
        // Last resort: first word of title
        regionKey = product.node.title.split(/\s+/)[0].toUpperCase().replace(/[^A-Z0-9]/g, '');
      }
    }
    
    // Validate region key (should never be empty)
    if (!regionKey || regionKey === 'UNKNOWN') {
      console.warn(`⚠️ Could not generate valid region key for: ${product.node.title}`);
      regionKey = `PRODUCT_${index}`;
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

/**
 * Generate appropriate product image URL based on product type
 * This determines what image should be uploaded to Shopify
 */
export function generateProductImageUrl(jsonProduct: any): string {
  const regionCodes = jsonProduct.region.split(',').map((c: string) => c.trim());
  const productName = jsonProduct.name.toUpperCase();
  
  // GLOBAL PRODUCTS (120+ countries)
  if (productName.includes('GLOBAL') || regionCodes.length >= 100) {
    // Use UN flag for global coverage
    return 'https://flagcdn.com/w320/un.png';
  }
  
  // CONTINENTAL/REGIONAL PRODUCTS
  if (productName.includes('AFRICA')) {
    // Use South Africa flag as representative
    return 'https://flagcdn.com/w320/za.png';
  }
  
  if (productName.includes('EUROPE')) {
    // Use EU flag
    return 'https://flagcdn.com/w320/eu.png';
  }
  
  if (productName.includes('ASIA')) {
    // Use first Asian country or China as representative
    const asianCodes = regionCodes.filter((c: string) => ['CN', 'JP', 'KR', 'TH', 'IN', 'SG', 'MY'].includes(c.toUpperCase()));
    const code = asianCodes[0] || regionCodes[0];
    return `https://flagcdn.com/w320/${code.toLowerCase()}.png`;
  }
  
  if (productName.includes('AMERICAS') || productName.includes('NORTH AMERICA') || productName.includes('SOUTH AMERICA')) {
    // Use USA flag for Americas
    return 'https://flagcdn.com/w320/us.png';
  }
  
  // MULTI-COUNTRY but not a major continent (e.g., 5-20 countries)
  if (regionCodes.length >= 5 && regionCodes.length < 100) {
    // Use first country's flag
    const code = regionCodes[0].toLowerCase();
    return `https://flagcdn.com/w320/${code}.png`;
  }
  
  // SINGLE COUNTRY or small multi-country (1-4 countries)
  if (jsonProduct.locationNetworkList && jsonProduct.locationNetworkList.length > 0) {
    const code = jsonProduct.locationNetworkList[0].locationCode.toLowerCase();
    return `https://flagcdn.com/w320/${code}.png`;
  }
  
  // Fallback: use first region code
  const code = regionCodes[0].toLowerCase();
  return `https://flagcdn.com/w320/${code}.png`;
}

/**
 * Get the primary product image URL from Shopify
 */
export function getProductImageUrl(product: ShopifyProduct): string | null {
  const firstImage = product.node.images.edges[0]?.node;
  return firstImage?.url || null;
}

/**
 * Get the product image alt text
 */
export function getProductImageAlt(product: ShopifyProduct): string {
  const firstImage = product.node.images.edges[0]?.node;
  return firstImage?.altText || product.node.title;
}

/**
 * Check if product has an image
 */
export function hasProductImage(product: ShopifyProduct): boolean {
  return product.node.images.edges.length > 0 && !!product.node.images.edges[0]?.node.url;
}

/**
 * Check if product1 has LARGER coverage than product2
 * Returns true if product1 covers ALL regions of product2 AND MORE
 * This is the primary method for determining if a product should be shown as a "larger regional package"
 */
export function hasLargerCoverage(
  product1: ShopifyProduct,
  product2: ShopifyProduct
): boolean {
  const regions1 = getRegionCodes(product1);
  const regions2 = getRegionCodes(product2);
  
  // Use network coverage as fallback if region codes missing
  let codes1: string[], codes2: string[];
  
  if (regions1.length === 0 || regions2.length === 0) {
    const coverage1 = getNetworkCoverage(product1);
    const coverage2 = getNetworkCoverage(product2);
    codes1 = coverage1.map(c => c.locationCode.toUpperCase());
    codes2 = coverage2.map(c => c.locationCode.toUpperCase());
  } else {
    codes1 = regions1.map(c => c.toUpperCase());
    codes2 = regions2.map(c => c.toUpperCase());
  }
  
  // Must cover ALL regions of product2 (superset check)
  const coversAll = codes2.every(code => codes1.includes(code));
  
  // Must cover MORE regions than product2 (proper superset)
  const coversMore = codes1.length > codes2.length;
  
  return coversAll && coversMore;
}

/**
 * @deprecated Use hasLargerCoverage() instead - this only checks scope labels, not actual coverage
 * Determine the scope size of a region/product
 * Returns: 'single' | 'small-multi' | 'continental' | 'global'
 */
export function getRegionScope(product: ShopifyProduct): 'single' | 'small-multi' | 'continental' | 'global' {
  const title = product.node.title.toUpperCase();
  const regionCodes = getRegionCodes(product);
  const coverage = getNetworkCoverage(product);
  
  // Global products (120+ countries)
  if (title.includes('GLOBAL') || regionCodes.length >= 100 || coverage.length >= 100) {
    return 'global';
  }
  
  // Continental products (10+ countries)
  if (
    title.includes('AFRICA') || 
    title.includes('EUROPE') || 
    title.includes('ASIA') || 
    title.includes('AMERICAS') ||
    regionCodes.length >= 10 ||
    coverage.length >= 10
  ) {
    return 'continental';
  }
  
  // Small multi-region (2-9 countries)
  if (regionCodes.length > 1 || coverage.length > 1) {
    return 'small-multi';
  }
  
  // Single country
  return 'single';
}

/**
 * @deprecated Use hasLargerCoverage() instead - this only compares scope hierarchy, not actual regions
 * Compare two region scopes to determine hierarchy
 * Returns true if scope1 is larger than scope2
 */
export function isLargerScope(scope1: string, scope2: string): boolean {
  const hierarchy = ['single', 'small-multi', 'continental', 'global'];
  return hierarchy.indexOf(scope1) > hierarchy.indexOf(scope2);
}

/**
 * Parse collection title to remove eSIM/eSIMs suffix
 * Examples:
 *   "Austria eSIMs" → "Austria"
 *   "Global eSIMs" → "Global"
 *   "Europe eSIM" → "Europe"
 */
export function parseCollectionName(title: string): string {
  return title.replace(/\s*eSIMs?$/i, '').trim();
}

/**
 * Parse collection title for page headers
 * Examples:
 *   "Austria eSIMs" → "Austria eSIM Plans"
 *   "Global eSIMs" → "Global eSIM Plans"
 */
export function parseCollectionTitle(title: string): string {
  return title.replace(/\s*eSIMs?$/i, ' eSIM Plans').trim();
}
