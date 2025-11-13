import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SHOPIFY_API_VERSION = '2025-07';
const SHOPIFY_ADMIN_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN');
const SHOPIFY_STORE_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN');

interface VariantFix {
  variantId: string;  // Full GID format
  productId: string;  // Full GID format
  sku: string;
}

const FIX_VARIANT_MUTATION = `
  mutation FixVariant($id: ID!, $input: ProductVariantInput!) {
    productVariantUpdate(id: $id, input: $input) {
      productVariant {
        id
        sku
        requiresShipping
        taxable
        inventoryPolicy
      }
      userErrors {
        field
        message
      }
    }
  }
`;

const PUBLISH_TO_CHANNEL_MUTATION = `
  mutation PublishToCurrentChannel($id: ID!) {
    publishablePublishToCurrentChannel(id: $id) {
      publishable {
        publicationCount
      }
      userErrors {
        field
        message
      }
    }
  }
`;

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { variants }: { variants: VariantFix[] } = await req.json();

    if (!variants || !Array.isArray(variants) || variants.length === 0) {
      return new Response(
        JSON.stringify({ error: 'Variants array required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`🔧 Fixing ${variants.length} variants...`);

    if (!SHOPIFY_STORE_DOMAIN || !SHOPIFY_ADMIN_TOKEN) {
      return new Response(
        JSON.stringify({ error: 'Shopify configuration missing' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const results = [];
    
    // Process variants individually (not in batch due to different IDs)
    for (const variant of variants) {
      try {
        // Fix variant settings
        const variables = {
          id: variant.variantId,
          input: {
            requiresShipping: false,
            taxable: false,
            inventoryPolicy: 'CONTINUE'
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
            body: JSON.stringify({ 
              query: FIX_VARIANT_MUTATION, 
              variables 
            })
          }
        );
        
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        
        const data = await response.json();
        
        if (data.errors) {
          throw new Error(`GraphQL errors: ${JSON.stringify(data.errors)}`);
        }
        
        if (data.data.productVariantUpdate.userErrors.length > 0) {
          throw new Error(data.data.productVariantUpdate.userErrors.map((e: any) => e.message).join(', '));
        }
        
        const fixed = data.data.productVariantUpdate.productVariant;
        console.log(`✅ Fixed variant ${variant.sku}:`, {
          requiresShipping: fixed.requiresShipping,
          taxable: fixed.taxable
        });
        
        // Also publish the product to ensure it's in sales channel
        await fetch(
          `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN!
            },
            body: JSON.stringify({ 
              query: PUBLISH_TO_CHANNEL_MUTATION, 
              variables: { id: variant.productId }
            })
          }
        );
        
        results.push({
          success: true,
          sku: variant.sku,
          variantId: variant.variantId
        });
      } catch (error) {
        console.error(`❌ Failed to fix ${variant.sku}:`, error);
        results.push({
          success: false,
          sku: variant.sku,
          error: error instanceof Error ? error.message : 'Unknown error'
        });
      }
      
      // Small delay between requests
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    const successCount = results.filter(r => r.success).length;
    console.log(`✅ Fixed ${successCount}/${variants.length} variants`);

    return new Response(JSON.stringify({ 
      success: true,
      results,
      summary: {
        total: variants.length,
        fixed: successCount,
        failed: variants.length - successCount
      }
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('Fix variants error:', error);
    return new Response(JSON.stringify({ 
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
