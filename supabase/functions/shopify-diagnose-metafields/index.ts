import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SHOPIFY_API_VERSION = '2025-07';

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const shopifyDomain = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN');
    const adminToken = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN');

    if (!shopifyDomain || !adminToken) {
      throw new Error('Missing Shopify configuration');
    }

    const shopifyUrl = `https://${shopifyDomain}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`;

    // Query first 3 products with their metafields
    const query = `
      query GetProductsWithMetafields {
        products(first: 3) {
          edges {
            node {
              id
              title
              handle
              metafields(namespace: "roam", first: 20) {
                edges {
                  node {
                    id
                    namespace
                    key
                    value
                    type
                    definition {
                      id
                      name
                    }
                  }
                }
              }
            }
          }
        }
      }
    `;

    console.log('Fetching products from Admin API...');

    const response = await fetch(shopifyUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': adminToken,
      },
      body: JSON.stringify({ query }),
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();

    if (data.errors) {
      console.error('GraphQL errors:', data.errors);
      throw new Error(`GraphQL errors: ${JSON.stringify(data.errors)}`);
    }

    const products = data.data.products.edges;

    console.log(`✓ Fetched ${products.length} products from Admin API`);

    // Format the response
    const diagnostics = products.map((product: any) => {
      const metafields = product.node.metafields.edges;
      
      return {
        productId: product.node.id,
        productTitle: product.node.title,
        handle: product.node.handle,
        metafields: metafields.map((mf: any) => ({
          key: mf.node.key,
          value: mf.node.value,
          type: mf.node.type,
          hasDefinition: !!mf.node.definition,
          definitionId: mf.node.definition?.id || null,
        })),
        metafieldCount: metafields.length,
      };
    });

    return new Response(
      JSON.stringify({
        success: true,
        products: diagnostics,
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (error) {
    console.error('Error in shopify-diagnose-metafields:', error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
