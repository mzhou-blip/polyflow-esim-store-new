import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SHOPIFY_API_VERSION = '2025-07';
const SHOPIFY_ADMIN_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN');
const SHOPIFY_STORE_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN');

const MUTATION_DELAY = 100;
const BATCH_PAUSE_INTERVAL = 10;

const GET_COLLECTION_ID_QUERY = `
  query getCollectionByHandle($handle: String!) {
    collectionByHandle(handle: $handle) {
      id
      title
    }
  }
`;

const UPDATE_COLLECTION_MUTATION = `
  mutation updateCollectionMetafields($input: CollectionInput!) {
    collectionUpdate(input: $input) {
      collection {
        id
        title
      }
      userErrors {
        field
        message
      }
    }
  }
`;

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
    const { collections } = await req.json();

    if (!collections || !Array.isArray(collections) || collections.length === 0) {
      return new Response(
        JSON.stringify({ error: 'collections array is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!SHOPIFY_STORE_DOMAIN || !SHOPIFY_ADMIN_TOKEN) {
      return new Response(
        JSON.stringify({ error: 'Shopify configuration missing' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`📝 Updating metafields for ${collections.length} collections...`);

    const results = {
      updated: 0,
      skipped: 0,
      errors: [] as Array<{ handle: string; error: string }>
    };

    for (let i = 0; i < collections.length; i++) {
      const collection = collections[i];
      const { handle, minPrice, bestNetwork } = collection;

      try {
        if (minPrice === undefined && !bestNetwork) {
          console.log(`⊘ [${i + 1}/${collections.length}] Skipping ${handle} - no metadata provided`);
          results.skipped++;
          continue;
        }

        const idResponse = await fetch(
          `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN!
            },
            body: JSON.stringify({
              query: GET_COLLECTION_ID_QUERY,
              variables: { handle }
            })
          }
        );

        if (!idResponse.ok) {
          throw new Error(`Failed to fetch collection: HTTP ${idResponse.status}`);
        }

        await checkRateLimit(idResponse);

        const idData = await idResponse.json();

        if (idData.errors) {
          throw new Error(JSON.stringify(idData.errors));
        }

        const collectionId = idData.data?.collectionByHandle?.id;
        const collectionTitle = idData.data?.collectionByHandle?.title;

        if (!collectionId) {
          throw new Error('Collection not found');
        }

        const metafields = [];
        
        if (minPrice !== undefined) {
          metafields.push({
            namespace: 'custom',
            key: 'min_price',
            type: 'number_decimal',
            value: minPrice.toString()
          });
        }
        
        if (bestNetwork) {
          metafields.push({
            namespace: 'custom',
            key: 'best_network',
            type: 'single_line_text_field',
            value: bestNetwork
          });
        }

        const updateResponse = await fetch(
          `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN!
            },
            body: JSON.stringify({
              query: UPDATE_COLLECTION_MUTATION,
              variables: {
                input: {
                  id: collectionId,
                  metafields: metafields
                }
              }
            })
          }
        );

        if (!updateResponse.ok) {
          throw new Error(`HTTP ${updateResponse.status}`);
        }

        await checkRateLimit(updateResponse);

        const updateData = await updateResponse.json();

        if (updateData.errors) {
          throw new Error(JSON.stringify(updateData.errors));
        }

        if (updateData.data.collectionUpdate.userErrors.length > 0) {
          throw new Error(
            updateData.data.collectionUpdate.userErrors
              .map((e: { field: string; message: string }) => `${e.field}: ${e.message}`)
              .join(', ')
          );
        }

        results.updated++;
        console.log(`✓ [${i + 1}/${collections.length}] Updated: ${collectionTitle} (${handle})`);
        console.log(`  → minPrice: ${minPrice}, bestNetwork: ${bestNetwork}`);

        if ((i + 1) % BATCH_PAUSE_INTERVAL === 0) {
          await new Promise(resolve => setTimeout(resolve, MUTATION_DELAY * 5));
        } else {
          await new Promise(resolve => setTimeout(resolve, MUTATION_DELAY));
        }

      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        results.errors.push({ handle, error: errorMsg });
        console.error(`✗ [${i + 1}/${collections.length}] Failed: ${handle} - ${errorMsg}`);
      }
    }

    console.log(`🎉 Complete! Updated: ${results.updated}, Skipped: ${results.skipped}, Errors: ${results.errors.length}`);

    return new Response(
      JSON.stringify({
        success: true,
        updated: results.updated,
        skipped: results.skipped,
        total: collections.length,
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
