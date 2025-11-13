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

const CREATE_PRODUCT_MUTATION = `
  mutation CreateProduct($input: ProductInput!) {
    productCreate(input: $input) {
      product {
        id
        title
        handle
      }
      userErrors {
        field
        message
      }
    }
  }
`;

const CREATE_VARIANTS_MUTATION = `
  mutation ProductVariantsBulkCreate($productId: ID!, $strategy: ProductVariantsBulkCreateStrategy, $variants: [ProductVariantsBulkInput!]!) {
    productVariantsBulkCreate(
      productId: $productId,
      strategy: $strategy,
      variants: $variants
    ) {
      product { id }
      productVariants { 
        id 
        title 
        price
        sku
        taxable
        inventoryPolicy
        inventoryItem {
          id
          requiresShipping
          tracked
        }
      }
      userErrors {
        field
        message
      }
    }
  }
`;

const PUBLISH_TO_CHANNEL_MUTATION = `
  mutation PublishToCurrentChannel($id: ID!) {
    publishablePublishToCurrentChannel(id: $id) {
      publishable {
        availablePublicationCount
        publicationCount
      }
      shop {
        publicationCount
      }
      userErrors {
        field
        message
      }
    }
  }
`;

async function createProduct(product: ProductToCreate, SHOPIFY_STORE_DOMAIN: string, SHOPIFY_ADMIN_TOKEN: string, SHOPIFY_API_VERSION: string) {
  const metafields = product.metafields.map(m => ({
    namespace: m.namespace,
    key: m.key,
    value: m.value,
    type: m.type
  }));
  
  const variables = {
    input: {
      title: product.title,
      vendor: 'Roam eSIM',
      productType: 'eSIM',
      status: 'ACTIVE',
      tags: product.tags,
      metafields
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
        query: CREATE_PRODUCT_MUTATION, 
        variables 
      })
    }
  );
  
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  
  const data = await response.json();
  
  if (data.errors) {
    console.error('GraphQL errors:', JSON.stringify(data.errors, null, 2));
    throw new Error(`GraphQL errors: ${JSON.stringify(data.errors)}`);
  }
  
  if (data.data.productCreate.userErrors.length > 0) {
    console.error('User errors:', JSON.stringify(data.data.productCreate.userErrors, null, 2));
    return {
      success: false,
      error: data.data.productCreate.userErrors.map((e: any) => `${e.field}: ${e.message}`).join(', '),
      step: 'product_creation'
    };
  }
  
  return {
    success: true,
    productId: data.data.productCreate.product.id
  };
}

async function createVariant(productId: string, sku: string, price: string, SHOPIFY_STORE_DOMAIN: string, SHOPIFY_ADMIN_TOKEN: string, SHOPIFY_API_VERSION: string) {
  console.log(`💰 Creating variant: SKU=${sku}, Price=${price}`);
  
  const variables = {
    productId,
    strategy: 'REMOVE_STANDALONE_VARIANT',
    variants: [{
      price,
      inventoryItem: {
        sku,
        tracked: false
      },
      inventoryPolicy: 'CONTINUE',
      taxable: false
    }]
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
        query: CREATE_VARIANTS_MUTATION, 
        variables 
      })
    }
  );
  
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  
  const data = await response.json();
  
  if (data.errors) {
    console.error('GraphQL errors:', JSON.stringify(data.errors, null, 2));
    throw new Error(`GraphQL errors: ${JSON.stringify(data.errors)}`);
  }
  
  if (data.data.productVariantsBulkCreate.userErrors.length > 0) {
    console.error('User errors:', JSON.stringify(data.data.productVariantsBulkCreate.userErrors, null, 2));
    return {
      success: false,
      error: data.data.productVariantsBulkCreate.userErrors.map((e: any) => `${e.field}: ${e.message}`).join(', '),
      step: 'variant_creation'
    };
  }
  
  // VERIFY THE VARIANT WAS CREATED CORRECTLY
  const variants = data.data.productVariantsBulkCreate.productVariants;
  if (variants && variants.length > 0) {
    const variant = variants[0];
    console.log(`✅ Variant created:`, {
      id: variant.id,
      sku: variant.sku,
      price: variant.price,
      requiresShipping: variant.inventoryItem?.requiresShipping,
      tracked: variant.inventoryItem?.tracked,
      taxable: variant.taxable,
      inventoryPolicy: variant.inventoryPolicy
    });
    
    // VALIDATE (requiresShipping will be set in Phase 4.5)
    const issues = [];
    if (variant.sku !== sku) issues.push(`SKU mismatch: expected ${sku}, got ${variant.sku}`);
    if (variant.price !== price) issues.push(`Price mismatch: expected ${price}, got ${variant.price}`);
    if (variant.taxable !== false) issues.push(`taxable should be false, got ${variant.taxable}`);
    
    if (issues.length > 0) {
      console.error('⚠️ VARIANT VALIDATION FAILED:', issues);
      return {
        success: false,
        error: `Variant validation failed: ${issues.join('; ')}`
      };
    }
  }
  
  return { success: true };
}

async function publishToOnlineStore(
  productId: string, 
  SHOPIFY_STORE_DOMAIN: string, 
  SHOPIFY_ADMIN_TOKEN: string, 
  SHOPIFY_API_VERSION: string
) {
  console.log(`📢 Publishing product ${productId} to Online Store...`);
  
  const variables = { id: productId };
  
  const response = await fetch(
    `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN
      },
      body: JSON.stringify({ 
        query: PUBLISH_TO_CHANNEL_MUTATION, 
        variables 
      })
    }
  );
  
  if (!response.ok) {
    console.error(`❌ Failed to publish: HTTP ${response.status}`);
    return { success: false, error: `HTTP ${response.status}` };
  }
  
  const data = await response.json();
  
  if (data.errors) {
    console.error('❌ GraphQL errors:', JSON.stringify(data.errors, null, 2));
    return { success: false, error: JSON.stringify(data.errors) };
  }
  
  if (data.data.publishablePublishToCurrentChannel.userErrors.length > 0) {
    const errors = data.data.publishablePublishToCurrentChannel.userErrors;
    console.error('❌ User errors:', JSON.stringify(errors, null, 2));
    return {
      success: false,
      error: errors.map((e: any) => `${e.field}: ${e.message}`).join(', ')
    };
  }
  
  const result = data.data.publishablePublishToCurrentChannel;
  console.log(`✅ Published! Publication count: ${result.publishable.publicationCount}`);
  return { success: true };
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

    const BATCH_SIZE = 10;
    const results: any[] = [];
    
    // Process in batches
    for (let i = 0; i < products.length; i += BATCH_SIZE) {
      const batch = products.slice(i, i + BATCH_SIZE);
      console.log(`Processing batch ${Math.floor(i / BATCH_SIZE) + 1}: ${batch.length} products`);
      
      const batchPromises = batch.map(async (product) => {
        try {
          // STEP 1: Create product (no variants)
          const productData = await createProduct(product, SHOPIFY_STORE_DOMAIN!, SHOPIFY_ADMIN_TOKEN!, SHOPIFY_API_VERSION);
          if (!productData.success) {
            return {
              ...productData,
              title: product.title,
              sku: product.sku
            };
          }
          
          // STEP 2: Create variant with SKU/price
          const variantData = await createVariant(
            productData.productId,
            product.sku,
            product.price,
            SHOPIFY_STORE_DOMAIN!,
            SHOPIFY_ADMIN_TOKEN!,
            SHOPIFY_API_VERSION
          );
          
          if (!variantData.success) {
            return {
              ...variantData,
              title: product.title,
              sku: product.sku,
              step: 'variant_creation'
            };
          }
          
          // STEP 3: Publish to Online Store
          const publishData = await publishToOnlineStore(
            productData.productId,
            SHOPIFY_STORE_DOMAIN!,
            SHOPIFY_ADMIN_TOKEN!,
            SHOPIFY_API_VERSION
          );
          
          if (!publishData.success) {
            console.warn(`⚠️ Product created but not published: ${product.title}`);
            // Don't fail - product exists, just not visible yet
          }
          
          return {
            success: true,
            productId: productData.productId.replace('gid://shopify/Product/', ''),
            title: product.title,
            sku: product.sku,
            published: publishData.success
          };
        } catch (error) {
          console.error(`❌ Failed: ${product.title}:`, error);
          return {
            success: false,
            title: product.title,
            sku: product.sku,
            error: error instanceof Error ? error.message : 'Unknown error'
          };
        }
      });

      const batchResults = await Promise.allSettled(batchPromises);
      results.push(...batchResults.map(r => r.status === 'fulfilled' ? r.value : { success: false, error: 'Promise rejected' }));

      // Rate limiting between batches
      if (i + BATCH_SIZE < products.length) {
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    }

    const successCount = results.filter(r => r.success).length;
    const failCount = results.filter(r => !r.success).length;

    console.log(`✅ Batch create complete: ${successCount} success, ${failCount} failed`);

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
