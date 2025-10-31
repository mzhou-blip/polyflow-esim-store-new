import { useQuery } from '@tanstack/react-query';
import { storefrontApiRequest, PRODUCTS_QUERY, ShopifyProduct } from '@/lib/shopify';

export function useShopifyProducts(limit: number = 250) {
  return useQuery({
    queryKey: ['shopify-products', limit],
    queryFn: async () => {
      const data = await storefrontApiRequest(PRODUCTS_QUERY, { first: limit });
      
      if (!data?.data?.products?.edges) {
        throw new Error('Failed to fetch products');
      }

      const products = data.data.products.edges as ShopifyProduct[];
      
      // 🔍 DIAGNOSTIC LOGGING - Storefront API Data
      console.group('🔍 Storefront API - Product Data Diagnostics');
      console.log(`📦 Total products fetched: ${products.length}`);
      
      // Sample first 3 products for detailed inspection
      products.slice(0, 3).forEach((product, index) => {
        console.group(`📋 Product ${index + 1}: ${product.node.title}`);
        console.log('Handle:', product.node.handle);
        console.log('Price:', product.node.priceRange.minVariantPrice.amount, product.node.priceRange.minVariantPrice.currencyCode);
        
        // Check each metafield
        console.group('🏷️ Metafields:');
        console.log('roamCode:', product.node.roamCode?.value || '❌ NULL');
        console.log('regionCodes:', product.node.regionCodes?.value || '❌ NULL');
        console.log('dataBytes:', product.node.dataBytes?.value || '❌ NULL');
        console.log('dataDisplay:', product.node.dataDisplay?.value || '❌ NULL');
        console.log('durationAmount:', product.node.durationAmount?.value || '❌ NULL');
        console.log('durationUnit:', product.node.durationUnit?.value || '❌ NULL');
        console.log('durationDisplay:', product.node.durationDisplay?.value || '❌ NULL');
        console.log('networkCoverage:', product.node.networkCoverage?.value ? '✅ HAS DATA' : '❌ NULL');
        console.groupEnd();
        
        console.groupEnd();
      });
      
      // Summary statistics
      const metafieldStats = {
        roamCode: products.filter(p => p.node.roamCode?.value).length,
        regionCodes: products.filter(p => p.node.regionCodes?.value).length,
        dataBytes: products.filter(p => p.node.dataBytes?.value).length,
        dataDisplay: products.filter(p => p.node.dataDisplay?.value).length,
        durationAmount: products.filter(p => p.node.durationAmount?.value).length,
        durationUnit: products.filter(p => p.node.durationUnit?.value).length,
        durationDisplay: products.filter(p => p.node.durationDisplay?.value).length,
        networkCoverage: products.filter(p => p.node.networkCoverage?.value).length,
      };
      
      console.group('📊 Metafield Availability Summary:');
      Object.entries(metafieldStats).forEach(([field, count]) => {
        const percentage = ((count / products.length) * 100).toFixed(1);
        const status = count === products.length ? '✅' : count === 0 ? '❌' : '⚠️';
        console.log(`${status} ${field}: ${count}/${products.length} (${percentage}%)`);
      });
      console.groupEnd();
      
      console.groupEnd();

      return products;
    },
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000, // 10 minutes
  });
}

export function getRoamProductCode(product: ShopifyProduct): string | null {
  // First check metafield
  if (product.node.roamCode?.value) {
    return product.node.roamCode.value;
  }
  
  // Fallback to variant SKU
  const firstVariant = product.node.variants.edges[0];
  if (firstVariant?.node.sku) {
    return firstVariant.node.sku;
  }
  
  return null;
}

export function getProductMetadata(product: ShopifyProduct) {
  return {
    roamCode: product.node.roamCode?.value || null,
    regionCodes: product.node.regionCodes?.value || null,
    dataDisplay: product.node.dataDisplay?.value || null,
    durationDisplay: product.node.durationDisplay?.value || null,
    networkType: '4G/5G', // Default value
    networkCoverage: product.node.networkCoverage?.value 
      ? JSON.parse(product.node.networkCoverage.value) 
      : null,
    activationMethod: 'Automatic', // Default value
  };
}
