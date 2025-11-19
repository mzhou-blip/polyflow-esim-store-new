/**
 * Creates Shopify Order Metafield Definitions to make eSIM metafields visible in admin
 * This makes metafields appear in Shopify admin UI and accessible in email templates
 */

import { corsHeaders } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const SHOPIFY_STORE_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN');
    const SHOPIFY_ADMIN_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN');

    if (!SHOPIFY_STORE_DOMAIN || !SHOPIFY_ADMIN_TOKEN) {
      throw new Error('Missing Shopify configuration');
    }

    const SHOPIFY_GRAPHQL_URL = `https://${SHOPIFY_STORE_DOMAIN}/admin/api/2025-07/graphql.json`;

    // Define order metafield definitions
    const orderMetafieldDefinitions = [
      {
        key: 'esim_qr_code_url',
        name: 'eSIM QR Code',
        description: 'QR code URL for eSIM activation - used in order confirmation emails',
        type: 'url',
        pinned: true,
      },
      {
        key: 'esim_iccid',
        name: 'eSIM ICCID',
        description: 'Unique identifier for the eSIM profile',
        type: 'single_line_text_field',
        pinned: true,
      },
      {
        key: 'esim_activation_code',
        name: 'eSIM Activation Code',
        description: 'LPA string for manual eSIM activation',
        type: 'single_line_text_field',
        pinned: true,
      },
      {
        key: 'esim_profiles',
        name: 'eSIM Profiles (Multiple)',
        description: 'JSON array of eSIM data for orders with multiple eSIMs',
        type: 'json',
        pinned: false,
      },
      {
        key: 'internal_order_id',
        name: 'Internal Order ID',
        description: 'UUID from our internal database linking to the order detail page',
        type: 'single_line_text_field',
        pinned: true,
      },
    ];

    const results = [];

    // Create each metafield definition
    for (const metafield of orderMetafieldDefinitions) {
      const mutation = `
        mutation CreateMetafieldDefinition($definition: MetafieldDefinitionInput!) {
          metafieldDefinitionCreate(definition: $definition) {
            createdDefinition {
              id
              namespace
              key
              name
              description
              type {
                name
              }
              ownerType
              pinned
              visibleToStorefrontApi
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
          namespace: 'custom',
          key: metafield.key,
          name: metafield.name,
          description: metafield.description,
          type: metafield.type,
          ownerType: 'ORDER',
          pinned: metafield.pinned,
          visibleToStorefrontApi: false, // Orders don't need storefront visibility
        },
      };

      const response = await fetch(SHOPIFY_GRAPHQL_URL, {
        method: 'POST',
        headers: {
          'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query: mutation, variables }),
      });

      const result = await response.json();

      if (result.data?.metafieldDefinitionCreate?.userErrors?.length > 0) {
        const errors = result.data.metafieldDefinitionCreate.userErrors;
        const isTaken = errors.some((e: any) => e.code === 'TAKEN');

        if (isTaken) {
          console.log(`✓ Metafield definition already exists: ${metafield.key}`);
          results.push({
            key: metafield.key,
            status: 'already_exists',
            message: 'Already exists',
          });
        } else {
          console.error(`❌ Failed to create ${metafield.key}:`, errors);
          results.push({
            key: metafield.key,
            status: 'error',
            message: errors.map((e: any) => e.message).join(', '),
          });
        }
      } else if (result.data?.metafieldDefinitionCreate?.createdDefinition) {
        console.log(`✅ Created metafield definition: ${metafield.key}`);
        results.push({
          key: metafield.key,
          status: 'created',
          message: 'Successfully created',
        });
      } else {
        console.error(`❌ Unexpected response for ${metafield.key}:`, result);
        results.push({
          key: metafield.key,
          status: 'error',
          message: 'Unexpected response',
        });
      }
    }

    const createdCount = results.filter((r) => r.status === 'created').length;
    const existingCount = results.filter((r) => r.status === 'already_exists').length;
    const errorCount = results.filter((r) => r.status === 'error').length;

    return new Response(
      JSON.stringify({
        success: true,
        message: `Created ${createdCount} new definitions, ${existingCount} already existed`,
        results,
        summary: {
          created: createdCount,
          already_exists: existingCount,
          errors: errorCount,
        },
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (error) {
    console.error('Error creating order metafield definitions:', error);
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
