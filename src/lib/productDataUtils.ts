import productsData from '@/data/products.json';
import type { Product, RegionGroup, LocationNetwork } from '@/types/product';

export function getProducts(): Product[] {
  return productsData as Product[];
}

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

export function getRegionDisplayName(regionCodes: string[], locations: LocationNetwork[]): string {
  if (regionCodes.length === 1 && locations.length === 1) {
    return locations[0].locationName;
  }
  
  const primaryLocation = locations[0]?.locationName || '';
  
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
  
  return `${primaryLocation} + ${regionCodes.length - 1} more`;
}

export function groupProductsByRegion(products: Product[]): RegionGroup[] {
  const regionMap = new Map<string, RegionGroup>();
  
  products.forEach(product => {
    const regionCodes = product.region.split(',');
    const regionKey = product.code.split('-')[0];
    
    if (!regionMap.has(regionKey)) {
      regionMap.set(regionKey, {
        regionKey,
        displayName: getRegionDisplayName(regionCodes, product.locationNetworkList),
        primaryFlag: product.locationNetworkList[0]?.locationLogo || '',
        regionCodes,
        coverage: product.locationNetworkList,
        products: [],
        productCount: 0,
        minPrice: product.price,
        isMultiRegion: regionCodes.length > 1,
        countryCount: regionCodes.length
      });
    }
    
    const region = regionMap.get(regionKey)!;
    region.products.push(product);
    region.productCount++;
    region.minPrice = Math.min(region.minPrice, product.price);
  });
  
  return Array.from(regionMap.values());
}

export function getProductsByRegionKey(regionKey: string, products: Product[]): Product[] {
  return products.filter(p => p.code.startsWith(regionKey + '-'));
}

export function getBestNetworkType(locations: LocationNetwork[]): string {
  const networkTypes = new Set<string>();
  locations.forEach(loc => {
    loc.operatorList.forEach(op => networkTypes.add(op.networkType));
  });
  
  if (networkTypes.has('5G')) return '5G';
  if (networkTypes.has('4G')) return '4G';
  if (networkTypes.has('3G')) return '3G';
  return 'Network';
}

export function categorizeProductType(product: Product): 'unlimited' | 'data-only' | 'calling-sms-data' {
  const name = product.name.toLowerCase();
  
  if (name.includes('unlimited') || product.duration.amount === 1) {
    return 'unlimited';
  }
  
  if (name.includes('calling') || name.includes('sms') || name.includes('voice')) {
    return 'calling-sms-data';
  }
  
  return 'data-only';
}

export function getFlagUrl(locationCode: string): string {
  return `https://flagcdn.com/w80/${locationCode.toLowerCase()}.png`;
}

export function getShopifyHandle(productName: string): string {
  return productName.toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
}
