import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SHOPIFY_API_VERSION = '2025-07';
const SHOPIFY_ADMIN_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN');
const SHOPIFY_STORE_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN');

// Rate limiting configuration
const MUTATION_DELAY = 100; // ms delay between mutations

// GraphQL mutation to set product status to draft
const SET_DRAFT_MUTATION = `
  mutation productUpdate($input: ProductInput!) {
    productUpdate(input: $input) {
      product {
        id
        title
        status
      }
      userErrors {
        field
        message
      }
    }
  }
`;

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

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { productIds } = await req.json();

    if (!productIds || !Array.isArray(productIds) || productIds.length === 0) {
      return new Response(
        JSON.stringify({ error: 'productIds array is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!SHOPIFY_STORE_DOMAIN || !SHOPIFY_ADMIN_TOKEN) {
      return new Response(
        JSON.stringify({ error: 'Shopify configuration missing' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`📝 Setting ${productIds.length} products to DRAFT status...`);

    const results = {
      updated: 0,
      errors: [] as Array<{ productId: string; error: string }>
    };

    // Process each product individually with error handling
    for (let i = 0; i < productIds.length; i++) {
      const productId = productIds[i];
      
      try {
        // Ensure productId is in GID format
        const gid = productId.startsWith('gid://shopify/Product/') 
          ? productId 
          : `gid://shopify/Product/${productId}`;

        const response = await fetch(
          `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN!
            },
            body: JSON.stringify({
              query: SET_DRAFT_MUTATION,
              variables: {
                input: {
                  id: gid,
                  status: 'DRAFT'
                }
              }
            })
          }
        );

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        // Check rate limit after update
        await checkRateLimit(response);

        const data = await response.json();

        if (data.errors) {
          throw new Error(JSON.stringify(data.errors));
        }

        if (data.data.productUpdate.userErrors.length > 0) {
          throw new Error(
            data.data.productUpdate.userErrors
              .map((e: { field: string; message: string }) => `${e.field}: ${e.message}`)
              .join(', ')
          );
        }

        results.updated++;
        console.log(`✓ [${i + 1}/${productIds.length}] Set to DRAFT: ${data.data.productUpdate.product.title}`);

        // Rate limiting: longer pause every 10 items
        if ((i + 1) % 10 === 0) {
          await new Promise(resolve => setTimeout(resolve, MUTATION_DELAY * 5));
        } else {
          await new Promise(resolve => setTimeout(resolve, MUTATION_DELAY));
        }

      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        results.errors.push({ productId, error: errorMsg });
        console.error(`✗ [${i + 1}/${productIds.length}] Failed: ${productId} - ${errorMsg}`);
      }
    }

    console.log(`🎉 Complete! Updated: ${results.updated}, Errors: ${results.errors.length}`);

    return new Response(
      JSON.stringify({
        success: true,
        updated: results.updated,
        total: productIds.length,
        errors: results.errors.length > 0 ? results.errors : undefined
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('❌ Fatal error:', error);
    return new Response(
      JSON.stringify({ 
        success: false,
        error: error instanceof Error ? error.message : String(error) 
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
