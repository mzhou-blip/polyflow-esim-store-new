import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SHOPIFY_API_VERSION = '2025-07';
const SHOPIFY_ADMIN_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN');
const SHOPIFY_STORE_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN');

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    if (!SHOPIFY_STORE_DOMAIN || !SHOPIFY_ADMIN_TOKEN) {
      throw new Error('Missing Shopify configuration');
    }

    console.log('Creating metafield definitions for collections...');

    const definitions = [
      {
        name: 'Minimum Price',
        namespace: 'custom',
        key: 'min_price',
        type: 'number_decimal',
        description: 'The minimum price for products in this collection'
      },
      {
        name: 'Best Network',
        namespace: 'custom',
        key: 'best_network',
        type: 'single_line_text_field',
        description: 'The best network type available (5G, 4G, or 3G)'
      }
    ];

    const results = [];

    for (const def of definitions) {
      const mutation = `
        mutation CreateMetafieldDefinition($definition: MetafieldDefinitionInput!) {
          metafieldDefinitionCreate(definition: $definition) {
            createdDefinition {
              id
              name
              namespace
              key
              type {
                name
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
        definition: {
          name: def.name,
          namespace: def.namespace,
          key: def.key,
          type: def.type,
          description: def.description,
          ownerType: 'COLLECTION'
        }
      };

      const response = await fetch(
        `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN,
          },
          body: JSON.stringify({ query: mutation, variables }),
        }
      );

      const data = await response.json();
      
      if (data.errors || data.data?.metafieldDefinitionCreate?.userErrors?.length > 0) {
        const errors = data.errors || data.data.metafieldDefinitionCreate.userErrors;
        // Check if error is "already exists" - that's okay
        const alreadyExists = errors.some((e: any) => 
          e.message?.includes('already') || e.message?.includes('taken')
        );
        
        if (alreadyExists) {
          console.log(`✅ Definition ${def.key} already exists`);
          results.push({ key: def.key, status: 'already_exists' });
        } else {
          console.error(`❌ Error creating ${def.key}:`, errors);
          results.push({ key: def.key, status: 'error', errors });
        }
      } else {
        console.log(`✅ Created definition: ${def.key}`);
        results.push({ 
          key: def.key, 
          status: 'created',
          id: data.data.metafieldDefinitionCreate.createdDefinition.id
        });
      }
    }

    return new Response(
      JSON.stringify({ success: true, results }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
