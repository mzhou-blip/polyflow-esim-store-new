import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SHOPIFY_API_VERSION = '2025-07';
const SHOPIFY_ADMIN_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN');
const SHOPIFY_STORE_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN');

interface ProductToCreate {
  title: string;
  sku: string;
  price: string;
  metafields: Array<{
    namespace: string;
    key: string;
    value: string;
    type: string;
  }>;
  tags: string[];
}

const PRODUCT_SET_MUTATION = `
  mutation productSet($input: ProductSetInput!) {
    productSet(input: $input) {
      product {
        id
        title
        handle
        vendor
        productType
        status
        variants(first: 1) {
          nodes {
            id
            sku
            price
            inventoryItem {
              id
              requiresShipping
            }
          }
        }
        metafields(first: 20) {
          nodes {
            id
            namespace
            key
            value
          }
        }
      }
      userErrors {
        field
        message
      }
    }
  }
`;

const INVENTORY_ITEM_UPDATE_MUTATION = `
  mutation InventoryItemUpdate($id: ID!, $input: InventoryItemUpdateInput!) {
    inventoryItemUpdate(id: $id, input: $input) {
      inventoryItem {
        id
        requiresShipping
        tracked
      }
      userErrors {
        field
        message
      }
    }
  }
`;

// Helper function for exponential backoff retry on throttle errors
async function withRetry<T>(
  operation: () => Promise<T>,
  operationName: string,
  maxRetries: number = 5
): Promise<T> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error: any) {
      const isThrottled = error?.message?.includes('THROTTLED') || 
                          error?.message?.includes('Throttled');
      
      if (!isThrottled || attempt === maxRetries) {
        throw error;
      }
      
      // Exponential backoff: 1s, 2s, 4s, 8s, 16s with ±20% jitter
      const baseDelay = 1000 * Math.pow(2, attempt);
      const jitter = Math.random() * 0.4 - 0.2;
      const delay = baseDelay * (1 + jitter);
      
      console.warn(`⚠️ ${operationName} throttled (attempt ${attempt + 1}/${maxRetries}). Retrying in ${Math.round(delay)}ms...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  throw new Error(`${operationName} failed after ${maxRetries} retries`);
}

async function createProduct(product: ProductToCreate, SHOPIFY_STORE_DOMAIN: string, SHOPIFY_ADMIN_TOKEN: string, SHOPIFY_API_VERSION: string) {
  return await withRetry(
    async () => {
      console.log(`  📝 Creating product with productSet: ${product.title}`);
      
      const variables = {
        input: {
          title: product.title,
          descriptionHtml: `<p>${product.title} - Digital eSIM delivered instantly via email</p>`,
          productType: 'eSIM',
          vendor: 'Roam eSIM',
          status: 'ACTIVE',
          productOptions: [
            {
              name: 'Plan',
              values: [
                { name: 'Standard' }
              ]
            }
          ],
          variants: [
            {
              optionValues: [
                {
                  optionName: 'Plan',
                  name: 'Standard'
                }
              ],
              price: product.price,
              sku: product.sku,
              taxable: false
            }
          ],
          metafields: product.metafields.map(m => ({
            namespace: m.namespace,
            key: m.key,
            value: m.value,
            type: m.type
          }))
        }
      };

      const response = await fetch(
        `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN
          },
          body: JSON.stringify({ 
            query: PRODUCT_SET_MUTATION, 
            variables 
          })
        }
      );

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      
      if (data.errors) {
        throw new Error(`GraphQL errors: ${JSON.stringify(data.errors)}`);
      }

      if (data.data.productSet.userErrors.length > 0) {
        throw new Error(`User errors: ${JSON.stringify(data.data.productSet.userErrors)}`);
      }

      const productId = data.data.productSet.product.id.replace('gid://shopify/Product/', '');
      const variantId = data.data.productSet.product.variants.nodes[0].id;
      const inventoryItemId = data.data.productSet.product.variants.nodes[0].inventoryItem.id;

      console.log(`  ✅ Created product: ${productId} (variant: ${variantId})`);
      
      return {
        success: true,
        productId,
        variantId,
        inventoryItemId
      };
    },
    `Create product: ${product.title}`
  );
}

async function fixInventoryItem(inventoryItemId: string, SHOPIFY_STORE_DOMAIN: string, SHOPIFY_ADMIN_TOKEN: string, SHOPIFY_API_VERSION: string) {
  return await withRetry(
    async () => {
      console.log(`  🔧 Fixing inventory item: ${inventoryItemId}`);
      
      const variables = {
        id: inventoryItemId,
        input: {
          requiresShipping: false,
          tracked: false
        }
      };

      const response = await fetch(
        `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN
          },
          body: JSON.stringify({ 
            query: INVENTORY_ITEM_UPDATE_MUTATION, 
            variables 
          })
        }
      );

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      
      if (data.errors) {
        throw new Error(`GraphQL errors: ${JSON.stringify(data.errors)}`);
      }

      if (data.data.inventoryItemUpdate.userErrors.length > 0) {
        throw new Error(`User errors: ${JSON.stringify(data.data.inventoryItemUpdate.userErrors)}`);
      }

      console.log(`  ✅ Fixed inventory item`);
      return { success: true };
    },
    `Fix inventory: ${inventoryItemId}`
  );
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { products } = await req.json() as { products: ProductToCreate[] };

    if (!products || !Array.isArray(products) || products.length === 0) {
      return new Response(JSON.stringify({ 
        success: false,
        error: 'Invalid products array'
      }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    if (!SHOPIFY_ADMIN_TOKEN || !SHOPIFY_STORE_DOMAIN) {
      return new Response(JSON.stringify({ 
        success: false,
        error: 'Missing Shopify configuration'
      }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    console.log(`🚀 Starting batch create for ${products.length} products`);
    
    const BATCH_SIZE = 5; // Reduced from 10 to 5 to avoid rate limits
    const results: any[] = [];

    for (let i = 0; i < products.length; i += BATCH_SIZE) {
      const batch = products.slice(i, i + BATCH_SIZE);
      console.log(`\n📦 Processing batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(products.length / BATCH_SIZE)}`);

      const batchPromises = batch.map(async (product, index) => {
        // Stagger product creation within batch
        if (index > 0) {
          await new Promise(resolve => setTimeout(resolve, 250 * index));
        }
        
        try {
          // Phase 1: Create product
          const createResult = await createProduct(product, SHOPIFY_STORE_DOMAIN, SHOPIFY_ADMIN_TOKEN, SHOPIFY_API_VERSION);
          
          // Phase 2: Fix inventory settings
          const fixResult = await fixInventoryItem(
            createResult.inventoryItemId,
            SHOPIFY_STORE_DOMAIN,
            SHOPIFY_ADMIN_TOKEN,
            SHOPIFY_API_VERSION
          );

          if (!fixResult.success) {
            console.warn(`  ⚠️ Created product but couldn't fix inventory settings`);
          }

          return {
            success: true,
            productId: createResult.productId,
            variantId: createResult.variantId,
            title: product.title,
            sku: product.sku
          };

        } catch (error: any) {
          const isThrottled = error?.message?.includes('THROTTLED');
          
          if (isThrottled) {
            console.error(`  ⚠️ Throttled after retries: ${product.title}`);
          } else {
            console.error(`  ❌ Error processing ${product.title}:`, error);
          }
          
          return {
            success: false,
            title: product.title,
            sku: product.sku,
            error: error instanceof Error ? error.message : 'Unknown error',
            wasThrottled: isThrottled
          };
        }
      });

      const batchResults = await Promise.allSettled(batchPromises);
      results.push(...batchResults.map(r => r.status === 'fulfilled' ? r.value : { success: false, error: 'Promise rejected' }));

      // Wait between batches to avoid rate limits
      if (i + BATCH_SIZE < products.length) {
        console.log(`⏳ Waiting 1000ms before next batch...`);
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }

    const successCount = results.filter(r => r.success).length;
    const failCount = results.filter(r => !r.success).length;
    const throttledCount = results.filter(r => !r.success && r.wasThrottled).length;

    console.log(`\n✅ Batch create complete:`);
    console.log(`   Success: ${successCount}`);
    console.log(`   Failed: ${failCount}`);
    if (throttledCount > 0) {
      console.warn(`   ⚠️ Throttled (after retries): ${throttledCount}`);
    }

    return new Response(JSON.stringify({ 
      success: true,
      results,
      summary: {
        total: products.length,
        success: successCount,
        failed: failCount,
        throttled: throttledCount
      }
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('❌ Batch create error:', error);
    return new Response(JSON.stringify({ 
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
