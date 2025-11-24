import { corsHeaders } from '../_shared/cors.ts';

const SHOPIFY_API_VERSION = '2025-01';
const SHOPIFY_ADMIN_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN');
const SHOPIFY_STORE_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN');

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const collectionsQuery = `
      query getCollections($first: Int!, $after: String) {
        collections(first: $first, after: $after) {
          pageInfo {
            hasNextPage
            endCursor
          }
          edges {
            node {
              id
              title
              handle
              minPrice: metafield(namespace: "custom", key: "min_price") {
                value
                type
              }
              bestNetwork: metafield(namespace: "custom", key: "best_network") {
                value
                type
              }
            }
          }
        }
      }
    `;

    if (!SHOPIFY_STORE_DOMAIN || !SHOPIFY_ADMIN_TOKEN) {
      throw new Error('Missing Shopify configuration');
    }

    const shopifyUrl = `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`;
    
    let allCollections: any[] = [];
    let hasNextPage = true;
    let afterCursor: string | null = null;
    let pageCount = 0;

    console.log('🔍 Starting to fetch all collections from Shopify...');

    while (hasNextPage) {
      pageCount++;
      console.log(`📄 Fetching page ${pageCount}...`);

      const response: Response = await fetch(shopifyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN,
        },
        body: JSON.stringify({
          query: collectionsQuery,
          variables: {
            first: 250,
            after: afterCursor,
          },
        }),
      });

      if (!response.ok) {
        throw new Error(`Shopify API error: ${response.status} ${response.statusText}`);
      }

      const data: any = await response.json();

      if (data.errors) {
        throw new Error(`GraphQL errors: ${JSON.stringify(data.errors)}`);
      }

      const collections = data.data?.collections?.edges || [];
      allCollections = allCollections.concat(collections);

      hasNextPage = data.data?.collections?.pageInfo?.hasNextPage || false;
      afterCursor = data.data?.collections?.pageInfo?.endCursor || null;

      console.log(`✅ Page ${pageCount}: Fetched ${collections.length} collections`);
    }

    console.log(`🎉 Total collections fetched: ${allCollections.length}`);

    // Transform to simpler format
    const formattedCollections = allCollections.map(edge => ({
      id: edge.node.id,
      title: edge.node.title,
      handle: edge.node.handle,
      minPrice: edge.node.minPrice,
      bestNetwork: edge.node.bestNetwork,
    }));

    return new Response(
      JSON.stringify({
        success: true,
        collections: formattedCollections,
        total: formattedCollections.length,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('❌ Error fetching collections:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: errorMessage,
        collections: [],
      }),
      { 
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});
