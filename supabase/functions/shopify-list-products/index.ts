import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SHOPIFY_API_VERSION = '2025-07';
const SHOPIFY_ADMIN_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN');
const SHOPIFY_STORE_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN');

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { limit = 250 } = await req.json();

    console.log('Fetching ALL products from Shopify with cursor pagination...');

    const query = `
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
              description
              handle
              variants(first: 1) {
                edges {
                  node {
                    id
                    title
                    sku
                    price
                    availableForSale
                    requiresShipping
                    taxable
                    inventoryPolicy
                    inventoryItem {
                      tracked
                    }
                  }
                }
              }
              images(first: 1) {
                edges {
                  node {
                    url
                  }
                }
              }
              metafields(first: 20, namespace: "roam") {
                edges {
                  node {
                    namespace
                    key
                    value
                  }
                }
              }
            }
          }
        }
      }
    `;

    if (!SHOPIFY_STORE_DOMAIN || !SHOPIFY_ADMIN_TOKEN) {
      console.error('Missing Shopify config', {
        hasDomain: !!SHOPIFY_STORE_DOMAIN,
        hasToken: !!SHOPIFY_ADMIN_TOKEN,
      });
      return new Response(
        JSON.stringify({
          error: 'Shopify configuration missing. Set SHOPIFY_STORE_PERMANENT_DOMAIN and SHOPIFY_ADMIN_ACCESS_TOKEN.'
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const allProducts: any[] = [];
    let hasNextPage = true;
    let cursor: string | null = null;
    let pageCount = 0;

    // Fetch all pages with cursor-based pagination
    while (hasNextPage) {
      pageCount++;
      const variables: any = { first: limit };
      if (cursor) {
        variables.after = cursor;
      }

      console.log(`Fetching page ${pageCount}...`);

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

      if (!response.ok) {
        const errorText = await response.text();
        console.error('Shopify API error:', response.status, errorText);
        throw new Error(`HTTP ${response.status}: ${errorText}`);
      }

      const data = await response.json();

      if (data.errors) {
        console.error('GraphQL errors:', data.errors);
        throw new Error(`GraphQL errors: ${JSON.stringify(data.errors)}`);
      }

      const products = data.data.products.edges;
      allProducts.push(...products);

      hasNextPage = data.data.products.pageInfo.hasNextPage;
      cursor = data.data.products.pageInfo.endCursor;

      console.log(`Page ${pageCount}: Fetched ${products.length} products (Total: ${allProducts.length})`);

      // Small delay to respect rate limits
      if (hasNextPage) {
        await new Promise(resolve => setTimeout(resolve, 200));
      }
    }

    console.log(`✅ Successfully fetched ALL ${allProducts.length} products in ${pageCount} pages`);

    return new Response(JSON.stringify({ 
      products: allProducts,
      total: allProducts.length,
      pages: pageCount
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('Error fetching products:', error);
    const message = error instanceof Error ? error.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
