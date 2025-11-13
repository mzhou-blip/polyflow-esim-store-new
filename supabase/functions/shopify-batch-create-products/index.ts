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

// GraphQL query to get publication ID for Online Store
const GET_PUBLICATIONS_QUERY = `
  query GetPublications {
    publications(first: 10) {
      edges {
        node {
          id
          name
        }
      }
    }
  }
`;

// GraphQL mutation to publish product to specific publication
const PUBLISH_TO_PUBLICATION_MUTATION = `
  mutation PublishProduct($id: ID!, $input: [PublicationInput!]!) {
    publishablePublish(id: $id, input: $input) {
      publishable {
        availablePublicationsCount {
          count
        }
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
      return {
        success: false,
        error: `GraphQL errors: ${JSON.stringify(data.errors)}`,
        step: 'product_set'
      };
    }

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
  console.log(`🔧 Setting requiresShipping=false for ${inventoryItemId}...`);
  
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
    console.error(`❌ Failed to update inventory item: HTTP ${response.status}`);
    return { success: false, error: `HTTP ${response.status}` };
  }
  
  const data = await response.json();
  
  if (data.errors) {
    console.error('❌ GraphQL errors:', JSON.stringify(data.errors, null, 2));
    return { success: false, error: JSON.stringify(data.errors) };
  }
  
  if (data.data.inventoryItemUpdate.userErrors.length > 0) {
    const errors = data.data.inventoryItemUpdate.userErrors;
    console.error('❌ User errors:', JSON.stringify(errors, null, 2));
    return {
      success: false,
      error: errors.map((e: any) => `${e.field}: ${e.message}`).join(', ')
    };
  }
  
  const result = data.data.inventoryItemUpdate.inventoryItem;
  console.log(`✅ Inventory updated! requiresShipping: ${result.requiresShipping}, tracked: ${result.tracked}`);
  return { success: true };
}

async function publishToOnlineStore(
  productId: string, 
  SHOPIFY_STORE_DOMAIN: string, 
  SHOPIFY_ADMIN_TOKEN: string, 
  SHOPIFY_API_VERSION: string
) {
  console.log(`📢 Publishing product ${productId} to Online Store...`);
  
  // Phase 1: Get the Online Store publication ID
  console.log('  🔍 Looking up Online Store publication ID...');
  const publicationsResponse = await fetch(
    `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN
      },
      body: JSON.stringify({ query: GET_PUBLICATIONS_QUERY })
    }
  );
  
  if (!publicationsResponse.ok) {
    console.error(`❌ Failed to get publications: HTTP ${publicationsResponse.status}`);
    return { success: false, error: `HTTP ${publicationsResponse.status}` };
  }
  
  const publicationsData = await publicationsResponse.json();
  
  if (publicationsData.errors) {
    console.error('❌ GraphQL errors:', JSON.stringify(publicationsData.errors, null, 2));
    return { success: false, error: JSON.stringify(publicationsData.errors) };
  }
  
  // Find the "Online Store" publication
  const publications = publicationsData.data.publications.edges;
  const onlineStore = publications.find((pub: any) => 
    pub.node.name.toLowerCase().includes('online store')
  );
  
  if (!onlineStore) {
    console.error('❌ Online Store publication not found');
    return { success: false, error: 'Online Store publication not found' };
  }
  
  const publicationId = onlineStore.node.id;
  console.log(`  ✅ Found Online Store: ${publicationId}`);
  
  // Phase 2: Publish to the Online Store publication
  console.log('  📤 Publishing to Online Store...');
  const variables = {
    id: productId,
    input: [
      {
        publicationId: publicationId
      }
    ]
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
        query: PUBLISH_TO_PUBLICATION_MUTATION, 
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
  
  if (data.data.publishablePublish.userErrors.length > 0) {
    const errors = data.data.publishablePublish.userErrors;
    console.error('❌ User errors:', JSON.stringify(errors, null, 2));
    return {
      success: false,
      error: errors.map((e: any) => `${e.field}: ${e.message}`).join(', ')
    };
  }
  
  console.log(`✅ Published to Online Store`);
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
          console.log(`\n📦 Processing: ${product.title}`);
          
          // PHASE 1: Create product atomically (product + variant + metafields)
          console.log('  📝 Step 1/3: Creating product with productSet...');
          const productData = await createProduct(product, SHOPIFY_STORE_DOMAIN!, SHOPIFY_ADMIN_TOKEN!, SHOPIFY_API_VERSION);
          
          if (!productData.success) {
            return {
              ...productData,
              title: product.title,
              sku: product.sku
            };
          }
          
          console.log(`  ✅ Product created: ${productData.productId}`);
          console.log(`     - SKU: ${productData.sku}`);
          console.log(`     - Price: $${productData.price}`);
          
          // PHASE 2: Publish to Online Store
          console.log('  📢 Step 2/3: Publishing to Online Store...');
          const publishData = await publishToOnlineStore(
            productData.productId,
            SHOPIFY_STORE_DOMAIN!,
            SHOPIFY_ADMIN_TOKEN!,
            SHOPIFY_API_VERSION
          );
          
          if (!publishData.success) {
            console.warn(`  ⚠️ Product created but not published: ${product.title}`);
          } else {
            console.log(`  ✅ Published to Online Store`);
          }
          
          // PHASE 3: Fix inventory item (requiresShipping = false)
          console.log('  🔧 Step 3/3: Setting requiresShipping=false...');
          const fixData = await fixInventoryItem(
            productData.inventoryItemId,
            SHOPIFY_STORE_DOMAIN!,
            SHOPIFY_ADMIN_TOKEN!,
            SHOPIFY_API_VERSION
          );
          
          if (!fixData.success) {
            console.warn(`  ⚠️ Could not update requiresShipping: ${fixData.error}`);
          } else {
            console.log(`  ✅ Inventory settings updated`);
          }
          
          return {
            success: true,
            productId: productData.productId.replace('gid://shopify/Product/', ''),
            variantId: productData.variantId,
            inventoryItemId: productData.inventoryItemId,
            title: product.title,
            sku: product.sku,
            price: productData.price,
            published: publishData.success,
            requiresShippingFixed: fixData.success
          };
          
        } catch (error) {
          console.error(`  ❌ Failed: ${product.title}:`, error);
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
