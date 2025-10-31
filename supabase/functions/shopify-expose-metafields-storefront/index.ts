import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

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

    const shopifyUrl = `https://${shopifyDomain}/admin/api/2025-07/graphql.json`;

    // Define metafields to expose
    const metafields = [
      { key: 'product_code', name: 'Product Code', type: 'single_line_text_field' },
      { key: 'region_codes', name: 'Region Codes', type: 'single_line_text_field' },
      { key: 'data_bytes', name: 'Data Bytes', type: 'number_integer' },
      { key: 'data_display', name: 'Data Display', type: 'single_line_text_field' },
      { key: 'duration_amount', name: 'Duration Amount', type: 'number_integer' },
      { key: 'duration_unit', name: 'Duration Unit', type: 'single_line_text_field' },
      { key: 'duration_display', name: 'Duration Display', type: 'single_line_text_field' },
      { key: 'network_coverage', name: 'Network Coverage', type: 'json' },
    ];

    const results = [];

    for (const metafield of metafields) {
      const mutation = `
        mutation CreateMetafieldDefinition($definition: MetafieldDefinitionInput!) {
          metafieldDefinitionCreate(definition: $definition) {
            createdDefinition {
              id
              namespace
              key
              name
              type {
                name
              }
              access {
                storefront
              }
            }
            userErrors {
              field
              message
              code
            }
          }
        }
      `;

      const variables = {
        definition: {
          namespace: 'roam',
          key: metafield.key,
          name: metafield.name,
          type: metafield.type,
          ownerType: 'PRODUCT',
          access: {
            storefront: 'PUBLIC_READ',
          },
        },
      };

      console.log(`Creating definition for ${metafield.key}...`);

      const response = await fetch(shopifyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': adminToken,
        },
        body: JSON.stringify({
          query: mutation,
          variables,
        }),
      });

      const responseData = await response.json();

      if (responseData.errors) {
        console.error(`GraphQL error for ${metafield.key}:`, responseData.errors);
        results.push({
          key: metafield.key,
          success: false,
          error: responseData.errors[0]?.message || 'GraphQL error',
        });
        continue;
      }

      const { createdDefinition, userErrors } = responseData.data.metafieldDefinitionCreate;

      if (userErrors && userErrors.length > 0) {
        // Check if error is "already exists" - this is OK
        const alreadyExists = userErrors.some((err: any) => 
          err.code === 'TAKEN' || err.message?.includes('already exists')
        );

        if (alreadyExists) {
          console.log(`Definition for ${metafield.key} already exists (OK)`);
          results.push({
            key: metafield.key,
            success: true,
            message: 'Already exposed (no changes needed)',
          });
        } else {
          console.error(`User error for ${metafield.key}:`, userErrors);
          results.push({
            key: metafield.key,
            success: false,
            error: userErrors[0]?.message || 'Unknown error',
          });
        }
        continue;
      }

      console.log(`✓ Successfully exposed ${metafield.key} to Storefront API`);
      results.push({
        key: metafield.key,
        success: true,
        definitionId: createdDefinition.id,
        storefrontAccess: createdDefinition.access.storefront,
      });
    }

    const successCount = results.filter((r) => r.success).length;
    const totalCount = metafields.length;

    console.log(`Setup complete: ${successCount}/${totalCount} metafields exposed`);

    return new Response(
      JSON.stringify({
        success: successCount === totalCount,
        message: `✓ ${successCount}/${totalCount} metafields exposed to Storefront API`,
        results,
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (error) {
    console.error('Error in shopify-expose-metafields-storefront:', error);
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
