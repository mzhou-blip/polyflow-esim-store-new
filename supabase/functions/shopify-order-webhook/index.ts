import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { cancelShopifyOrder } from '../_shared/cancel-shopify-order.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-shopify-hmac-sha256, x-shopify-shop-domain, x-shopify-topic',
}

const SHOPIFY_WEBHOOK_SECRET = Deno.env.get('SHOPIFY_WEBHOOK_SECRET')
const ROAM_API_BASE_URL = 'https://ujdklmbaipwtqobrvban.supabase.co/functions/v1/api-gateway'
const ROAM_API_KEY = Deno.env.get('ROAM_API_KEY')
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    console.log('📥 Received Shopify webhook')
    
    // 1. VERIFY WEBHOOK SIGNATURE (CRITICAL FOR SECURITY)
    const hmacHeader = req.headers.get('x-shopify-hmac-sha256')
    const body = await req.text()
    
    if (!hmacHeader || !(await verifyShopifyWebhook(body, hmacHeader))) {
      console.error('❌ Invalid webhook signature')
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { 
        status: 401, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }
    
    const shopifyOrder = JSON.parse(body)
    console.log('✅ Verified webhook for order:', shopifyOrder.order_number)
    
    // 2. PARSE SHOPIFY ORDER DATA
    const orderData: any = {
      shopify_order_id: shopifyOrder.id.toString(),
      shopify_order_number: shopifyOrder.order_number.toString(),
      customer_email: shopifyOrder.email,
      customer_name: shopifyOrder.customer?.first_name && shopifyOrder.customer?.last_name
        ? `${shopifyOrder.customer.first_name} ${shopifyOrder.customer.last_name}`
        : null,
      total_amount: parseFloat(shopifyOrder.total_price),
      currency: shopifyOrder.currency,
      status: 'pending',
    items: shopifyOrder.line_items.map((item: any) => ({
      product_id: item.product_id.toString(),
      product_title: item.name,
      variant_id: item.variant_id.toString(),
      variant_title: item.variant_title,
      variant_sku: item.sku,
      line_item_id: item.id.toString(), // Store Shopify's line item ID for fulfillment
      quantity: item.quantity,
      price: parseFloat(item.price),
      currency: shopifyOrder.currency,
      image_url: item.image?.src || null
    }))
    }
    
    // 3. FIND USER BY EMAIL
    const supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!)
    
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id')
      .eq('email', orderData.customer_email)
      .single()
    
    if (profileError || !profile) {
      console.error('❌ User not found:', orderData.customer_email)
      return new Response(JSON.stringify({ 
        error: 'User not found. Customer must have an account.' 
      }), { 
        status: 400, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }
    
    orderData.user_id = profile.id
    
    // Check if order already exists (prevent duplicates)
    const { data: existingOrder } = await supabase
      .from('orders')
      .select('id')
      .eq('shopify_order_id', orderData.shopify_order_id)
      .single()

    if (existingOrder) {
      console.log('⚠️ Order already exists:', existingOrder.id)
      return new Response(JSON.stringify({ 
        success: true,
        orderId: existingOrder.id,
        message: 'Order already processed'
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }
    
    // 4. CREATE ORDER IN DATABASE
    const { data: order, error: orderError } = await supabase
      .from('orders')
      .insert(orderData)
      .select('id')
      .single()
    
    if (orderError) {
      console.error('❌ Failed to create order:', orderError)
      throw new Error('Failed to create order in database')
    }
    
    console.log('✅ Order created in database:', order.id)
    
    // Clear user's cart from database after successful order creation
    console.log('Clearing user cart from database...');
    const { error: cartClearError } = await supabase
      .from('shopify_carts')
      .delete()
      .eq('user_id', orderData.user_id)
    
    if (cartClearError) {
      console.error('Error clearing cart:', cartClearError);
    } else {
      console.log('✅ Cart cleared for user:', orderData.user_id);
    }
    
    // 5. CALL ROAM API FOR FULFILLMENT
    const products = orderData.items.map((item: any) => ({
      productCode: item.variant_sku,
      quantity: item.quantity
    }))
    
    console.log('📞 Calling Roam API with products:', products)
    
    const roamResponse = await fetch(
      `${ROAM_API_BASE_URL}/v1/orders/create`,
      {
        method: 'POST',
        headers: {
          'X-API-Key': ROAM_API_KEY!,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          idempotencyKey: order.id, // Use database UUID for proper idempotency
          products
        })
      }
    )
    
    const roamData = await roamResponse.json()
    
    if (!roamData.success) {
      console.error('❌ Roam API error:', roamData)
      
      // Cancel the Shopify order with automatic refund
      let cancellationResult;
      if (orderData.shopify_order_id) {
        console.log('🔴 Cancelling Shopify order due to product unavailability...');
        cancellationResult = await cancelShopifyOrder(
          orderData.shopify_order_id,
          'INVENTORY', // Reason: product out of stock
          true,        // Notify customer
          true         // Process refund
        );

        if (cancellationResult.success) {
          console.log('✅ Order cancelled and refunded in Shopify (async job:', cancellationResult.jobId, ')');
          
          // Determine user-friendly cancel reason
          const errorMessage = roamData.error?.message || JSON.stringify(roamData);
          let cancelReason = 'Product out of stock';
          if (errorMessage.includes('not found') || errorMessage.includes('inactive')) {
            cancelReason = 'Product out of stock';
          } else if (errorMessage.includes('temporarily unavailable')) {
            cancelReason = 'Product temporarily unavailable';
          }

          // Update order in database as cancelled
          // Note: Refund details are processed asynchronously by Shopify
          await supabase
            .from('orders')
            .update({
              status: 'cancelled',
              cancelled_at: new Date().toISOString(),
              cancel_reason: cancelReason,
              last_fulfillment_error: JSON.stringify(roamData),
              updated_at: new Date().toISOString()
            })
            .eq('id', order.id);

          // Return success since we properly handled the failure
          return new Response(JSON.stringify({ 
            success: true,
            orderId: order.id,
            status: 'cancelled',
            message: 'Order cancelled due to product unavailability. Customer refunded and notified.'
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
        } else {
          console.error('❌ Failed to cancel order in Shopify:', cancellationResult.error);
        }
      }
      
      // Fallback: If cancellation failed or no Shopify order ID, mark as failed
      await supabase
        .from('orders')
        .update({
          status: 'failed',
          last_fulfillment_error: JSON.stringify(roamData),
          updated_at: new Date().toISOString()
        })
        .eq('id', order.id)
      
      throw new Error(`Roam API error: ${JSON.stringify(roamData)}`)
    }
    
    const roamOrder = roamData.data.order
    console.log('✅ Roam order created:', roamOrder.orderId)
    
    // 6. UPDATE ORDER WITH ROAM DATA
    await supabase
      .from('orders')
      .update({
        roam_order_id: roamOrder.orderId,
        roam_transaction_ref: roamOrder.transactionReference,
        roam_status: roamOrder.status,
        roam_items_status: roamOrder.items,
        estimated_fulfillment_time: roamOrder.estimatedFulfillmentTime,
        status: 'processing',
        updated_at: new Date().toISOString()
      })
      .eq('id', order.id)
    
    console.log('✅ Order updated with Roam data')
    
    // 7. TODO: Set up polling or webhook for Roam fulfillment completion
    // When eSIM codes arrive, update order status to 'completed'
    // and send email to customer
    
    return new Response(JSON.stringify({ 
      success: true,
      orderId: order.id,
      roamOrderId: roamOrder.orderId
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
    
  } catch (error) {
    console.error('❌ Webhook processing failed:', error)
    return new Response(
      JSON.stringify({ 
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error occurred'
      }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )
  }
})

async function verifyShopifyWebhook(body: string, hmacHeader: string): Promise<boolean> {
  const secret = SHOPIFY_WEBHOOK_SECRET
  if (!secret) {
    console.error('❌ SHOPIFY_WEBHOOK_SECRET not configured')
    return false
  }
  
  try {
    // Use Web Crypto API (Deno-native, works in edge runtime)
    const encoder = new TextEncoder()
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    )
    
    const signature = await crypto.subtle.sign(
      'HMAC',
      key,
      encoder.encode(body)
    )
    
    // Convert to base64 for comparison
    const digest = btoa(String.fromCharCode(...new Uint8Array(signature)))
    
    const isValid = digest === hmacHeader
    if (!isValid) {
      console.error('❌ HMAC mismatch - webhook signature invalid')
    }
    return isValid
  } catch (error) {
    console.error('❌ HMAC verification error:', error)
    return false
  }
}
