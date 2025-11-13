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
        taxable
        inventoryPolicy
        inventoryItem {
          id
          requiresShipping
          tracked
        }
      }
      userErrors {
        field
        message
      }
    }
  }
`;

const INVENTORY_ITEM_UPDATE_MUTATION = `
  mutation InventoryItemUpdate($id: ID!, $input: InventoryItemUpdateInput!) {
    inventoryItemUpdate(id: $id, input: $input) {
      inventoryItem {
        id
        requiresShipping
        tracked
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
        // Step 1: Update variant settings (taxable, inventoryPolicy)
        const variantVariables = {
          id: variant.variantId,
          input: {
            taxable: false,
            inventoryPolicy: 'CONTINUE'
          }
        };
        
        const variantResponse = await fetch(
          `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN!
            },
            body: JSON.stringify({ 
              query: FIX_VARIANT_MUTATION, 
              variables: variantVariables 
            })
          }
        );
        
        if (!variantResponse.ok) {
          throw new Error(`HTTP ${variantResponse.status}`);
        }
        
        const variantData = await variantResponse.json();
        
        if (variantData.errors) {
          throw new Error(`GraphQL errors: ${JSON.stringify(variantData.errors)}`);
        }
        
        if (variantData.data.productVariantUpdate.userErrors.length > 0) {
          throw new Error(variantData.data.productVariantUpdate.userErrors.map((e: any) => e.message).join(', '));
        }
        
        const updatedVariant = variantData.data.productVariantUpdate.productVariant;
        console.log(`✅ Step 1: Updated variant ${variant.sku}:`, {
          taxable: updatedVariant.taxable,
          inventoryPolicy: updatedVariant.inventoryPolicy
        });

        // Step 2: Update inventory item settings (requiresShipping, tracked)
        const inventoryItemId = updatedVariant.inventoryItem.id;
        const inventoryVariables = {
          id: inventoryItemId,
          input: {
            requiresShipping: false,
            tracked: false
          }
        };

        const inventoryResponse = await fetch(
          `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN!
            },
            body: JSON.stringify({ 
              query: INVENTORY_ITEM_UPDATE_MUTATION, 
              variables: inventoryVariables 
            })
          }
        );

        if (!inventoryResponse.ok) {
          throw new Error(`Inventory HTTP ${inventoryResponse.status}`);
        }

        const inventoryData = await inventoryResponse.json();

        if (inventoryData.errors) {
          throw new Error(`Inventory GraphQL errors: ${JSON.stringify(inventoryData.errors)}`);
        }

        if (inventoryData.data.inventoryItemUpdate.userErrors.length > 0) {
          throw new Error(inventoryData.data.inventoryItemUpdate.userErrors.map((e: any) => e.message).join(', '));
        }

        const updatedInventory = inventoryData.data.inventoryItemUpdate.inventoryItem;
        console.log(`✅ Step 2: Updated inventory item for ${variant.sku}:`, {
          requiresShipping: updatedInventory.requiresShipping,
          tracked: updatedInventory.tracked
        });

        console.log(`✅ Complete fix for variant ${variant.sku}:`, {
          taxable: updatedVariant.taxable,
          inventoryPolicy: updatedVariant.inventoryPolicy,
          requiresShipping: updatedInventory.requiresShipping,
          tracked: updatedInventory.tracked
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
