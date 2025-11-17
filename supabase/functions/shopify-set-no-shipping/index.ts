import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SHOPIFY_API_VERSION = '2025-07';
const SHOPIFY_ADMIN_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN');
const SHOPIFY_STORE_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN');

// Rate limiting configuration
const BATCH_SIZE = 50;            // Products per page
const DELAY_BETWEEN_BATCHES = 500; // ms delay between batches
const MUTATION_DELAY = 100;        // ms delay between mutations

// Rate limit monitoring helper
async function checkRateLimit(response: Response) {
  const throttleStatus = response.headers.get('X-Shopify-Shop-Api-Call-Limit');
  if (throttleStatus) {
    const [current, max] = throttleStatus.split('/').map(Number);
    const usage = (current / max) * 100;
    
    if (usage > 80) {
      console.log(`⚠️  Rate limit at ${usage.toFixed(1)}% - pausing 2s...`);
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }
}

// GraphQL query to fetch all products with inventory items
const GET_PRODUCTS_QUERY = `
  query GetProducts($first: Int!, $after: String) {
    products(first: $first, after: $after) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          id
          title
          variants(first: 100) {
            edges {
              node {
                id
                title
                inventoryItem {
                  id
                  requiresShipping
                }
              }
            }
          }
        }
      }
    }
  }
`;

// Mutation to update inventory item
const INVENTORY_ITEM_UPDATE_MUTATION = `
  mutation InventoryItemUpdate($id: ID!, $input: InventoryItemInput!) {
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

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    console.log('🚚 Starting no-shipping bulk update...');

    if (!SHOPIFY_STORE_DOMAIN || !SHOPIFY_ADMIN_TOKEN) {
      return new Response(
        JSON.stringify({ error: 'Shopify configuration missing' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // PHASE 1: Fetch all products with pagination
    const allInventoryItems: Array<{
      id: string;
      productTitle: string;
      variantTitle: string;
      requiresShipping: boolean;
    }> = [];
    
    let hasNextPage = true;
    let cursor: string | null = null;
    let pageCount = 0;

    while (hasNextPage) {
      pageCount++;
      const variables: any = { first: BATCH_SIZE };
      if (cursor) {
        variables.after = cursor;
      }

      console.log(`📦 Fetching page ${pageCount}...`);

      const response = await fetch(
        `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN!
          },
          body: JSON.stringify({ query: GET_PRODUCTS_QUERY, variables })
        }
      );

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      // Check rate limit after fetch
      await checkRateLimit(response);

      const data = await response.json();

      if (data.errors) {
        throw new Error(`GraphQL errors: ${JSON.stringify(data.errors)}`);
      }

      // Extract inventory items from all product variants
      const products = data.data.products.edges;
      for (const productEdge of products) {
        const product = productEdge.node;
        for (const variantEdge of product.variants.edges) {
          const variant = variantEdge.node;
          allInventoryItems.push({
            id: variant.inventoryItem.id,
            productTitle: product.title,
            variantTitle: variant.title,
            requiresShipping: variant.inventoryItem.requiresShipping
          });
        }
      }

      hasNextPage = data.data.products.pageInfo.hasNextPage;
      cursor = data.data.products.pageInfo.endCursor;

      // Delay between batches to avoid rate limits
      if (hasNextPage) {
        await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_BATCHES));
      }
    }

    console.log(`✅ Fetched ${allInventoryItems.length} total inventory items from ${pageCount} pages`);

    // PHASE 2: Filter items that need updating
    const itemsToUpdate = allInventoryItems.filter(item => item.requiresShipping === true);
    const alreadyCorrect = allInventoryItems.length - itemsToUpdate.length;

    console.log(`📊 Analysis: ${itemsToUpdate.length} need updating, ${alreadyCorrect} already correct`);

    if (itemsToUpdate.length === 0) {
      return new Response(
        JSON.stringify({
          updated: 0,
          skipped: alreadyCorrect,
          errors: [],
          message: 'All products already configured correctly!'
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // PHASE 3: Update items individually with per-item error handling
    const results = {
      updated: 0,
      skipped: alreadyCorrect,
      errors: [] as string[]
    };

    for (let i = 0; i < itemsToUpdate.length; i++) {
      const item = itemsToUpdate[i];
      
      try {
        const updateResponse = await fetch(
          `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN!
            },
            body: JSON.stringify({
              query: INVENTORY_ITEM_UPDATE_MUTATION,
              variables: {
                id: item.id,
                input: {
                  requiresShipping: false
                }
              }
            })
          }
        );

        if (!updateResponse.ok) {
          throw new Error(`HTTP ${updateResponse.status}`);
        }

        // Check rate limit after update
        await checkRateLimit(updateResponse);

        const updateData = await updateResponse.json();

        if (updateData.errors) {
          throw new Error(JSON.stringify(updateData.errors));
        }

        if (updateData.data.inventoryItemUpdate.userErrors.length > 0) {
          throw new Error(JSON.stringify(updateData.data.inventoryItemUpdate.userErrors));
        }

        results.updated++;
        console.log(`✓ [${i + 1}/${itemsToUpdate.length}] ${item.productTitle} - ${item.variantTitle}`);

        // Rate limiting: longer pause every 10 items
        if ((i + 1) % 10 === 0) {
          await new Promise(resolve => setTimeout(resolve, MUTATION_DELAY * 5));
        } else {
          await new Promise(resolve => setTimeout(resolve, MUTATION_DELAY));
        }

      } catch (error) {
        const errorMsg = `${item.productTitle} - ${item.variantTitle}: ${error instanceof Error ? error.message : String(error)}`;
        results.errors.push(errorMsg);
        console.error(`✗ [${i + 1}/${itemsToUpdate.length}] ${errorMsg}`);
      }
    }

    console.log(`🎉 Complete! Updated: ${results.updated}, Errors: ${results.errors.length}`);

    return new Response(
      JSON.stringify(results),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('❌ Fatal error:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : String(error) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
