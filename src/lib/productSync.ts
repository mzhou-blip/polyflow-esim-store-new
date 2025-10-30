import { supabase } from '@/integrations/supabase/client';
import { getProducts, getShopifyHandle } from './productDataUtils';
import { storefrontApiRequest, PRODUCTS_QUERY } from './shopify';

export interface SyncResult {
  success: boolean;
  synced: number;
  total: number;
  missing: number;
  error?: string;
}

export interface SyncStatus {
  totalShopifyProducts: number;
  totalRoamProducts: number;
  mappedProducts: number;
  unmappedProducts: number;
}

export async function getSyncStatus(): Promise<SyncStatus> {
  try {
    const roamProducts = getProducts();
    
    // Fetch Shopify products count
    const shopifyData = await storefrontApiRequest(PRODUCTS_QUERY, { first: 250 });
    const shopifyProductsCount = shopifyData?.data?.products?.edges?.length || 0;
    
    // Fetch mapped products count
    const { count: mappedCount, error } = await supabase
      .from('product_roam_mappings')
      .select('*', { count: 'exact', head: true });
    
    if (error) {
      console.error('Error fetching mapped products count:', error);
      return {
        totalShopifyProducts: shopifyProductsCount,
        totalRoamProducts: roamProducts.length,
        mappedProducts: 0,
        unmappedProducts: roamProducts.length
      };
    }
    
    return {
      totalShopifyProducts: shopifyProductsCount,
      totalRoamProducts: roamProducts.length,
      mappedProducts: mappedCount || 0,
      unmappedProducts: Math.max(0, roamProducts.length - (mappedCount || 0))
    };
  } catch (error) {
    console.error('Error getting sync status:', error);
    return {
      totalShopifyProducts: 0,
      totalRoamProducts: 0,
      mappedProducts: 0,
      unmappedProducts: 0
    };
  }
}

export async function syncProductMappings(): Promise<SyncResult> {
  try {
    const roamProducts = getProducts();
    
    // Fetch all Shopify products
    const shopifyData = await storefrontApiRequest(PRODUCTS_QUERY, { first: 250 });
    
    if (!shopifyData?.data?.products?.edges) {
      throw new Error('Failed to fetch Shopify products');
    }
    
    const shopifyProducts = shopifyData.data.products.edges;
    
    // Create lookup map by handle
    const shopifyMap = new Map();
    shopifyProducts.forEach((product: any) => {
      shopifyMap.set(product.node.handle, product.node);
    });
    
    const mappings = [];
    const notFound = [];
    
    for (const roamProduct of roamProducts) {
      const handle = getShopifyHandle(roamProduct.name);
      const shopifyProduct = shopifyMap.get(handle);
      
      if (shopifyProduct && shopifyProduct.variants?.edges?.[0]) {
        // Extract data details
        const dataBytes = roamProduct.dataBytes;
        const dataUnit = dataBytes >= 1073741824 ? 'GB' : 'MB';
        const dataAmount = dataBytes >= 1073741824 
          ? dataBytes / 1073741824 
          : dataBytes / 1048576;
        
        mappings.push({
          shopify_product_id: shopifyProduct.id,
          shopify_variant_id: shopifyProduct.variants.edges[0].node.id,
          roam_product_code: roamProduct.code,
          expected_price: roamProduct.price,
          product_name: roamProduct.name,
          region: roamProduct.region,
          data_amount: Math.round(dataAmount),
          data_unit: dataUnit,
          duration: roamProduct.duration.amount,
          duration_unit: roamProduct.duration.unit
        });
      } else {
        notFound.push(roamProduct.name);
      }
    }
    
    if (mappings.length === 0) {
      return {
        success: false,
        synced: 0,
        total: roamProducts.length,
        missing: roamProducts.length,
        error: 'No matching Shopify products found. Please create Shopify products first.'
      };
    }
    
    // Batch insert/update mappings with upsert
    const { error } = await supabase
      .from('product_roam_mappings')
      .upsert(mappings, { 
        onConflict: 'shopify_product_id',
        ignoreDuplicates: false 
      });
    
    if (error) {
      console.error('Sync error:', error);
      return { 
        success: false, 
        error: error.message, 
        synced: 0, 
        total: roamProducts.length,
        missing: roamProducts.length
      };
    }
    
    return { 
      success: true, 
      synced: mappings.length, 
      total: roamProducts.length,
      missing: notFound.length 
    };
    
  } catch (error) {
    console.error('Product sync error:', error);
    return {
      success: false,
      synced: 0,
      total: 0,
      missing: 0,
      error: error instanceof Error ? error.message : 'Unknown error occurred'
    };
  }
}
