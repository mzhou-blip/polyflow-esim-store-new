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

    // Query metafield definitions with full details
    const query = `
      query GetMetafieldDefinitions {
        metafieldDefinitions(first: 20, ownerType: PRODUCT, namespace: "roam") {
          edges {
            node {
              id
              namespace
              key
              name
              description
              type {
                name
              }
              access {
                storefront
              }
              validations {
                name
                value
              }
            }
          }
        }
      }
    `;

    console.log('Fetching detailed metafield definitions...');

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

    const definitions = data.data.metafieldDefinitions.edges;

    console.log(`✓ Found ${definitions.length} metafield definitions`);

    return new Response(
      JSON.stringify({
        success: true,
        apiVersion: SHOPIFY_API_VERSION,
        count: definitions.length,
        definitions: definitions.map((def: any) => def.node),
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (error) {
    console.error('Error in shopify-list-metafield-definitions:', error);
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
