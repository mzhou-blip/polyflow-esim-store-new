import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SHOPIFY_API_VERSION = '2025-07';
const SHOPIFY_ADMIN_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN');
const SHOPIFY_STORE_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN');

async function fetchMetafieldDefinitions(shopifyUrl: string, adminToken: string): Promise<Record<string, string>> {
  const query = `
    query {
      metafieldDefinitions(first: 20, ownerType: PRODUCT, namespace: "roam") {
        edges {
          node {
            id
            key
          }
        }
      }
    }
  `;
  
  const response = await fetch(shopifyUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': adminToken,
    },
    body: JSON.stringify({ query }),
  });
  
  if (!response.ok) {
    throw new Error(`Failed to fetch definitions: ${response.status}`);
  }
  
  const data = await response.json();
  
  if (data.errors) {
    throw new Error(`GraphQL errors: ${JSON.stringify(data.errors)}`);
  }
  
  const definitions = data.data?.metafieldDefinitions?.edges || [];
  
  // Create map: key -> definitionId
  const map: Record<string, string> = {};
  definitions.forEach((def: any) => {
    map[def.node.key] = def.node.id;
  });
  
  console.log(`✓ Fetched ${Object.keys(map).length} metafield definitions from Shopify`);
  return map;
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { productId, metafields, tags } = await req.json();

    console.log('Updating metafields for product:', productId);
    console.log('Tags to update:', tags?.length || 0);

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

    const shopifyUrl = `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`;

    // ALWAYS fetch metafield definitions
    console.log('Fetching metafield definitions...');
    const definitionMap = await fetchMetafieldDefinitions(shopifyUrl, SHOPIFY_ADMIN_TOKEN);
    console.log('✓ Loaded definition map:', Object.keys(definitionMap));

    // Build GraphQL mutation for metafields
    const mutation = `
      mutation productUpdate($input: ProductInput!) {
        productUpdate(input: $input) {
          product {
            id
            tags
            metafields(first: 20) {
              edges {
                node {
                  namespace
                  key
                  value
                  definition {
                    id
                  }
                }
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

    const variables = {
      input: {
        id: productId.startsWith('gid://') ? productId : `gid://shopify/Product/${productId}`,
        tags: tags || [],
        metafields: metafields.map((mf: any) => {
          // Metafields auto-link to definitions based on namespace+key match
          // No need to pass definitionId - Shopify handles this automatically
          const metafieldObj: any = {
            namespace: mf.namespace,
            key: mf.key,
            value: mf.value,
            type: mf.type
          };
          
          if (definitionMap[mf.key]) {
            console.log(`✓ ${mf.key} will auto-link to definition ${definitionMap[mf.key]}`);
          } else {
            console.warn(`⚠️ No definition found for ${mf.key} - metafield may not be visible on Storefront API`);
          }
          
          return metafieldObj;
        })
      }
    };
 
    const response = await fetch(
      `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN!
        },
        body: JSON.stringify({ query: mutation, variables })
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

    if (data.data.productUpdate.userErrors.length > 0) {
      console.error('User errors:', data.data.productUpdate.userErrors);
      throw new Error(`User errors: ${JSON.stringify(data.data.productUpdate.userErrors)}`);
    }

    console.log('Successfully updated metafields for product:', productId);

    return new Response(JSON.stringify({ success: true, data: data.data }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('Error updating metafields:', error);
    const message = error instanceof Error ? error.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
