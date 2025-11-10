import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.76.1'
import { fulfillShopifyOrder } from '../_shared/shopify-fulfillment.ts'
import { syncEsimProfilesFromRoam } from '../_shared/sync-esim-profiles.ts'
import { updateShopifyOrderNote } from '../_shared/update-shopify-order-note.ts'

// Declare EdgeRuntime global for Deno Deploy
declare const EdgeRuntime: {
  waitUntil(promise: Promise<unknown>): void;
};

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-roam-signature',
}

interface WebhookPayload {
  event: string
  timestamp: number
  data: {
    orderId: string
    status: string
    totalAmount: number
    currency: string
    itemCount: number
    createdAt: string
    updatedAt: string
    idempotencyKey?: string
  }
}

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    console.log('🔔 Roam webhook received')
    
    // Parse webhook payload
    const payload: WebhookPayload = await req.json()
    console.log('📦 Webhook payload:', JSON.stringify(payload, null, 2))

    // Respond immediately with 200 OK (webhook best practice)
    const response = new Response(
      JSON.stringify({ received: true }),
      { 
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )

    // Process webhook in background
    EdgeRuntime.waitUntil(
      processWebhook(payload).catch(error => {
        console.error('❌ Background processing error:', error)
      })
    )

    return response

  } catch (error) {
    console.error('❌ Webhook error:', error)
    return new Response(
      JSON.stringify({ error: 'Webhook processing failed' }),
      { 
        status: 200, // Still return 200 to prevent retries
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )
  }
})

async function processWebhook(payload: WebhookPayload) {
  console.log('🔄 Processing webhook in background...')
  
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const supabase = createClient(supabaseUrl, supabaseServiceKey)

  try {
    // Extract Roam order ID
    const roamOrderId = payload.data.orderId
    console.log('🔍 Looking for order with roam_order_id:', roamOrderId)

    // Find order in database
    const { data: order, error: findError } = await supabase
      .from('orders')
      .select('*')
      .eq('roam_order_id', roamOrderId)
      .maybeSingle()

    if (findError) {
      console.error('❌ Error finding order:', findError)
      return
    }

    if (!order) {
      console.warn('⚠️ Order not found for roam_order_id:', roamOrderId)
      return
    }

    console.log('✅ Found order:', order.id)

    // Only process completed orders
    if (payload.event !== 'order.completed') {
      console.log('ℹ️ Skipping non-completed event:', payload.event)
      return
    }

    // Sync eSIM profiles from Roam API using shared function
    console.log('📞 Syncing eSIM profiles from Roam...')

    const syncResult = await syncEsimProfilesFromRoam(
      order.roam_order_id,
      order.id,
      order.user_id
    )

    if (!syncResult.success) {
      console.error('❌ Sync failed:', syncResult.error)
      
      await supabase
        .from('orders')
        .update({
          last_fulfillment_error: syncResult.error || 'Webhook sync failed',
          updated_at: new Date().toISOString()
        })
        .eq('id', order.id)
      
      // Don't fail webhook - just log error
      console.error('⚠️ Webhook processed but eSIM sync failed')
    }

    console.log(`✅ Synced ${syncResult.synced} eSIM(s), skipped ${syncResult.skipped}, failed ${syncResult.failed}`)

    // Update order status
    const { error: updateError } = await supabase
      .from('orders')
      .update({
        status: 'completed',
        fulfillment_completed_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        last_fulfillment_error: null,
        migrated_to_profiles: true // Mark as synced
      })
      .eq('id', order.id)

    if (updateError) {
      console.error('❌ Error updating order:', updateError)
      return
    }

    console.log('✅ Order updated successfully')

    // Update Shopify order note with eSIM data
    if (order.shopify_order_id) {
      const noteResult = await updateShopifyOrderNote(
        supabase,
        order.id,
        order.shopify_order_id
      )
      
      if (!noteResult.success) {
        console.error('⚠️ Failed to update order note:', noteResult.error)
        // Don't fail webhook - continue to fulfillment
      }
    }

    // Fulfill the Shopify order
    if (order.shopify_order_id) {
      console.log('📦 Fulfilling Shopify order:', order.shopify_order_id)
      
      const fulfillmentResult = await fulfillShopifyOrder(
        order.shopify_order_id,
        order.items,
        order.id,
        supabase
      )
      
      if (fulfillmentResult.success) {
        console.log('✅ Shopify order fulfilled successfully')
        
        // Update fulfillment_status in database
        await supabase
          .from('orders')
          .update({ 
            fulfillment_status: 'fulfilled',
            updated_at: new Date().toISOString()
          })
          .eq('id', order.id)
      } else {
        console.error('⚠️ Shopify fulfillment failed:', fulfillmentResult.error)
        
        // Log error but don't block - order is still completed in our system
        await supabase
          .from('orders')
          .update({ 
            last_fulfillment_error: `Shopify fulfillment failed: ${fulfillmentResult.error}`,
            updated_at: new Date().toISOString()
          })
          .eq('id', order.id)
      }
    } else {
      console.warn('⚠️ No shopify_order_id found - skipping Shopify fulfillment')
    }

  } catch (error) {
    console.error('❌ Webhook processing error:', error)
  }
}
