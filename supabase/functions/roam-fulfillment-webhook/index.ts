import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.76.1'
import { fulfillShopifyOrder } from '../_shared/shopify-fulfillment.ts'
import { parseLPA, parseProductCode, determineStatus } from '../_shared/esim-utils.ts'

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

    // Call roam-get-order function to retrieve eSIM profiles
    console.log('📞 Calling roam-get-order function...')
    
    const { data: getOrderResult, error: getOrderError } = await supabase.functions.invoke(
      'roam-get-order',
      {
        body: { roamOrderId }
      }
    )

    if (getOrderError) {
      console.error('❌ Error calling roam-get-order:', getOrderError)
      
      // Update order with error
      await supabase
        .from('orders')
        .update({
          last_fulfillment_error: JSON.stringify(getOrderError),
          fulfillment_attempts: (order.fulfillment_attempts || 0) + 1,
          updated_at: new Date().toISOString()
        })
        .eq('id', order.id)
      
      return
    }

    if (!getOrderResult.success) {
      console.error('❌ roam-get-order returned error:', getOrderResult.error)
      
      await supabase
        .from('orders')
        .update({
          last_fulfillment_error: getOrderResult.error,
          fulfillment_attempts: (order.fulfillment_attempts || 0) + 1,
          updated_at: new Date().toISOString()
        })
        .eq('id', order.id)
      
      return
    }

    console.log('✅ eSIM profiles retrieved successfully')

    // Insert eSIM profiles into esim_profiles table
    if (getOrderResult.orderData?.items && Array.isArray(getOrderResult.orderData.items)) {
      console.log('💾 Inserting eSIM profiles into database...')
      
      for (const item of getOrderResult.orderData.items) {
        try {
          const profile = item.esimProfile || item
          
          // Skip if missing required data
          if (!profile.iccid || !profile.lpa) {
            console.warn('⚠️ Skipping item - missing ICCID or LPA:', item)
            continue
          }

          // Parse LPA string
          const lpaData = parseLPA(profile.lpa)
          
          // Parse product code
          const productCode = item.productCode || item.code || ''
          const parsedProduct = parseProductCode(productCode)
          
          // Determine status
          const status = determineStatus(
            profile.status,
            profile.activatedAt,
            profile.expiresAt,
            profile.dataRemainingBytes
          )

          // Prepare eSIM profile data
          const esimProfileData = {
            user_id: order.user_id,
            order_id: order.id,
            product_title: item.productName || item.name || 'eSIM Plan',
            product_code: productCode,
            region: parsedProduct?.regionCode || item.region || 'UNKNOWN',
            region_code: parsedProduct?.regionCode || item.regionCode || null,
            data_amount: parsedProduct?.dataAmount || item.dataAmount || 0,
            data_unit: parsedProduct?.dataUnit || 'MB',
            duration_amount: parsedProduct?.durationAmount || item.durationAmount || 0,
            duration_unit: parsedProduct?.durationUnit || 'DAY',
            price_amount: item.price || item.amount || 0,
            price_currency: item.currency || 'USD',
            status,
            roam_status: profile.status,
            iccid: profile.iccid,
            lpa_string: profile.lpa,
            smdp_address: lpaData.smdpAddress || null,
            ios_activation_code: lpaData.iosActivationCode || null,
            qr_code_url: profile.qrCode || profile.qrCodeUrl || null,
            display_id: profile.displayId || profile.iccid.slice(-8),
            data_remaining_bytes: profile.dataRemainingBytes || null,
            usage_data: profile.usageData || null,
            purchased_at: order.created_at,
            activated_at: profile.activatedAt || null,
            expires_at: profile.expiresAt || null,
            last_synced_at: new Date().toISOString(),
          }

          // Insert into esim_profiles table
          const { error: insertError } = await supabase
            .from('esim_profiles')
            .insert(esimProfileData)

          if (insertError) {
            console.error('❌ Error inserting eSIM profile:', insertError, esimProfileData)
            // Continue with other profiles even if one fails
          } else {
            console.log('✅ Inserted eSIM profile:', profile.iccid)
          }
        } catch (itemError) {
          console.error('❌ Error processing eSIM item:', itemError, item)
          // Continue with other items
        }
      }
    }

    // Update order with eSIM details
    const { error: updateError } = await supabase
      .from('orders')
      .update({
        status: 'completed',
        roam_status: getOrderResult.orderData.status,
        esim_activation_codes: getOrderResult.esimActivationCodes,
        esim_qr_codes: getOrderResult.esimQrCodes,
        roam_items_status: getOrderResult.orderData.items,
        fulfillment_completed_at: getOrderResult.orderData.updatedAt,
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        roam_transaction_ref: getOrderResult.orderData.idempotencyKey
      })
      .eq('id', order.id)

    if (updateError) {
      console.error('❌ Error updating order:', updateError)
      return
    }

    console.log('✅ Order updated successfully with eSIM details')

    // Fulfill the Shopify order
    if (order.shopify_order_id) {
      console.log('📦 Fulfilling Shopify order:', order.shopify_order_id)
      
      const fulfillmentResult = await fulfillShopifyOrder(
        order.shopify_order_id,
        order.items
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
