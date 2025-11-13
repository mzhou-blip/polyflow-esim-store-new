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

interface RateLimitInfo {
  currentCost: number;
  availablePoints: number;
  restoreRate: number;
  maxPoints: number;
}

function extractRateLimitInfo(response: Response, data: any): RateLimitInfo | null {
  // Check HTTP 429 status
  if (response.status === 429) {
    return { currentCost: 0, availablePoints: 0, restoreRate: 0, maxPoints: 0 };
  }
  
  // Check GraphQL extensions for throttle status
  if (data?.extensions?.cost?.throttleStatus) {
    const throttle = data.extensions.cost.throttleStatus;
    return {
      currentCost: throttle.currentlyAvailable || 0,
      availablePoints: throttle.currentlyAvailable || 0,
      restoreRate: throttle.restoreRate || 0,
      maxPoints: throttle.maximumAvailable || 0
    };
  }
  
  return null;
}

async function handleRateLimit(attemptNumber: number): Promise<void> {
  const baseDelay = 2000; // 2 seconds base
  const maxDelay = 60000; // 60 seconds max
  const delay = Math.min(baseDelay * Math.pow(2, attemptNumber), maxDelay);
  
  console.log(`⏳ Rate limit hit. Waiting ${delay}ms before retry (attempt ${attemptNumber + 1})...`);
  await new Promise(resolve => setTimeout(resolve, delay));
}

async function makeShopifyRequest(
  query: string, 
  variables: any,
  operation: string
): Promise<{ success: boolean; data?: any; error?: string; rateLimited?: boolean }> {
  
  const MAX_RETRIES = 3;
  
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const response = await fetch(
      `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN!
        },
        body: JSON.stringify({ query, variables })
      }
    );
    
    // Check for rate limit (429)
    if (response.status === 429) {
      if (attempt < MAX_RETRIES - 1) {
        await handleRateLimit(attempt);
        continue; // Retry
      } else {
        return {
          success: false,
          error: 'Rate limit exceeded after 3 retries',
          rateLimited: true
        };
      }
    }
    
    if (!response.ok) {
      return {
        success: false,
        error: `HTTP error! status: ${response.status}`
      };
    }
    
    const data = await response.json();
    
    // Check GraphQL throttle status
    const rateLimitInfo = extractRateLimitInfo(response, data);
    if (rateLimitInfo) {
      console.log(`🔍 API Call: ${operation}`);
      console.log(`   Available: ${rateLimitInfo.availablePoints}/${rateLimitInfo.maxPoints} points`);
      console.log(`   Restore rate: ${rateLimitInfo.restoreRate} pts/sec`);
      
      if (rateLimitInfo.availablePoints < 100) {
        console.log(`⚠️ Low points remaining: ${rateLimitInfo.availablePoints}/${rateLimitInfo.maxPoints}`);
        console.log(`⏳ Proactive throttle: Waiting 2 seconds...`);
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
    }
    
    if (data.errors) {
      return {
        success: false,
        error: `GraphQL errors: ${JSON.stringify(data.errors)}`
      };
    }
    
    return { success: true, data };
  }
  
  return {
    success: false,
    error: 'Max retries exceeded'
  };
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


async function createProduct(product: ProductToCreate, SHOPIFY_STORE_DOMAIN: string, SHOPIFY_ADMIN_TOKEN: string, SHOPIFY_API_VERSION: string) {
  try {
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

    const result = await makeShopifyRequest(PRODUCT_SET_MUTATION, variables, `Create Product: ${product.title}`);
    
    if (!result.success) {
      return {
        success: false,
        error: result.error,
        step: 'product_set',
        rateLimited: result.rateLimited
      };
    }
    
    const data = result.data;

    if (data.data.productSet.userErrors.length > 0) {
      return {
        success: false,
        error: data.data.productSet.userErrors.map((e: any) => `${e.field}: ${e.message}`).join(', '),
        step: 'product_set'
      };
    }

    const createdProduct = data.data.productSet.product;
    const variant = createdProduct.variants.nodes[0];
    
    console.log(`  ✅ Product created atomically!`);
    console.log(`     - Product ID: ${createdProduct.id}`);
    console.log(`     - Variant ID: ${variant.id}`);
    console.log(`     - SKU: ${variant.sku}`);
    console.log(`     - Price: $${variant.price}`);
    console.log(`     - Requires Shipping: ${variant.inventoryItem.requiresShipping}`);

    return {
      success: true,
      productId: createdProduct.id,
      variantId: variant.id,
      inventoryItemId: variant.inventoryItem.id,
      sku: variant.sku,
      price: variant.price,
      requiresShipping: variant.inventoryItem.requiresShipping
    };

  } catch (error) {
    console.error(`  ❌ Error in productSet:`, error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      step: 'product_set'
    };
  }
}

async function fixInventoryItem(
  inventoryItemId: string,
  SHOPIFY_STORE_DOMAIN: string,
  SHOPIFY_ADMIN_TOKEN: string,
  SHOPIFY_API_VERSION: string
) {
  try {
    console.log(`  🔧 Setting requiresShipping=false for inventory item...`);
    
    const variables = {
      id: inventoryItemId,
      input: {
        requiresShipping: false,
        tracked: false
      }
    };

    const result = await makeShopifyRequest(INVENTORY_ITEM_UPDATE_MUTATION, variables, 'Update Inventory Item');
    
    if (!result.success) {
      return {
        success: false,
        error: result.error,
        rateLimited: result.rateLimited
      };
    }
    
    const data = result.data;
    
    if (data.data.inventoryItemUpdate.userErrors.length > 0) {
      const errors = data.data.inventoryItemUpdate.userErrors;
      return {
        success: false,
        error: errors.map((e: any) => `${e.field}: ${e.message}`).join(', ')
      };
    }
    
    const resultData = data.data.inventoryItemUpdate.inventoryItem;
    console.log(`  ✅ Inventory updated! requiresShipping: ${resultData.requiresShipping}, tracked: ${resultData.tracked}`);
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error in fixInventoryItem'
    };
  }
}


serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { products }: { products: ProductToCreate[] } = await req.json();

    if (!products || !Array.isArray(products) || products.length === 0) {
      return new Response(
        JSON.stringify({ error: 'Products array is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`Batch creating ${products.length} products...`);

    if (!SHOPIFY_STORE_DOMAIN || !SHOPIFY_ADMIN_TOKEN) {
      return new Response(
        JSON.stringify({ error: 'Shopify configuration missing' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log('✅ All configured. Starting sequential processing...\n');
    console.log('⚡ Processing: 1 product at a time with 500ms delay (safe rate limiting)');

    const results = [];
    const DELAY_BETWEEN_PRODUCTS = 500; // 500ms delay between products
    let processed = 0;

    // Process products sequentially (fail-fast)
    for (let i = 0; i < products.length; i++) {
      const product = products[i];
      console.log(`\n📦 Product ${i + 1}/${products.length}: ${product.title}`);
      
      try {
        // Phase 1: Create product
        console.log('  📝 Step 1/2: Creating product with productSet...');
        const createResult = await createProduct(product, SHOPIFY_STORE_DOMAIN!, SHOPIFY_ADMIN_TOKEN!, SHOPIFY_API_VERSION);
        
        if (!createResult.success) {
          const errorMsg = `Failed to create product "${product.title}": ${createResult.error}`;
          console.error(`❌ ${errorMsg}`);
          
          // FAIL-FAST: Stop immediately on error
          throw new Error(errorMsg);
        }

        console.log(`  ✅ Product created: ${createResult.productId}`);

        // Phase 2: Fix inventory item settings
        console.log('  🔧 Step 2/2: Setting requiresShipping=false...');
        const fixResult = await fixInventoryItem(
          createResult.inventoryItemId,
          SHOPIFY_STORE_DOMAIN!,
          SHOPIFY_ADMIN_TOKEN!,
          SHOPIFY_API_VERSION
        );
        
        if (!fixResult.success) {
          const errorMsg = `Product created but inventory fix failed for "${product.title}": ${fixResult.error}`;
          console.error(`❌ ${errorMsg}`);
          
          // FAIL-FAST: Stop immediately on error
          throw new Error(errorMsg);
        }

        console.log(`  ✅ Inventory settings updated`);

        results.push({
          success: true,
          productId: createResult.productId.replace('gid://shopify/Product/', ''),
          variantId: createResult.variantId,
          inventoryItemId: createResult.inventoryItemId,
          title: product.title,
          sku: product.sku,
          price: createResult.price,
          requiresShippingFixed: true
        });

        processed++;
        console.log(`✅ ${product.title} (${product.sku}) - Complete`);

        // Add delay between products (except for the last one)
        if (i < products.length - 1) {
          console.log(`⏳ Waiting ${DELAY_BETWEEN_PRODUCTS}ms before next product...`);
          await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_PRODUCTS));
        }
      } catch (error) {
        // Log the error and stop processing
        console.error(`\n🛑 Sync stopped at product ${i + 1}/${products.length}`);
        console.error(`   Successfully processed: ${processed} products`);
        console.error(`   Error: ${error instanceof Error ? error.message : 'Unknown error'}`);
        
        // Return partial results with error
        return new Response(
          JSON.stringify({
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
            processed: processed,
            total: products.length,
            results: results,
            summary: {
              total: products.length,
              success: processed,
              failed: products.length - processed,
              stopped: true
            },
            message: `Sync stopped after processing ${processed}/${products.length} products due to error`
          }),
          {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          }
        );
      }
    }

    const successCount = results.filter(r => r.success).length;
    const failCount = results.filter(r => !r.success).length;

    console.log(`\n✅ Batch create complete: ${successCount} success, ${failCount} failed`);

    return new Response(JSON.stringify({ 
      success: true,
      results,
      summary: {
        total: products.length,
        success: successCount,
        failed: failCount
      }
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('Batch create error:', error);
    return new Response(JSON.stringify({ 
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
