import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const ROAM_API_BASE_URL = 'https://ujdklmbaipwtqobrvban.supabase.co/functions/v1/api-gateway'
const ROAM_API_KEY = Deno.env.get('ROAM_API_KEY')
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  let orderId: string | undefined
  
  try {
    const body = await req.json()
    orderId = body.orderId
    
    console.log('Processing order:', orderId)
    
    // Initialize Supabase client
    const supabase = createClient(
      SUPABASE_URL!,
      SUPABASE_SERVICE_ROLE_KEY!
    )
    
    // 1. Get order from database
    const { data: order, error: fetchError } = await supabase
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .single()
    
    if (fetchError) {
      console.error('Error fetching order:', fetchError)
      throw new Error(`Failed to fetch order: ${fetchError.message}`)
    }
    
    if (!order) {
      throw new Error('Order not found')
    }
    
    console.log('Order fetched:', order.shopify_order_number)
    
    // 2. Extract Roam product codes from order items (from variant SKU)
    const products = order.items.map((item: any) => {
      // The variant SKU should contain the Roam product code (set during upload)
      const roamProductCode = item.variant_sku
      
      if (!roamProductCode) {
        console.error(`❌ No SKU found for product: ${item.product_title} (variant: ${item.variant_title})`)
        throw new Error(
          `Product "${item.product_title}" is missing a SKU. ` +
          `Please ensure products are uploaded via /admin/upload with proper SKU configuration.`
        )
      }
      
      console.log('✅ Product mapped:', item.product_title, '->', roamProductCode)
      
      return {
        productCode: roamProductCode,
        quantity: item.quantity,
        expectedPrice: Math.round(parseFloat(item.price) * 100) // Convert to cents
      }
    })
    
    console.log('All products mapped, calling Roam API...')
    
    // 3. Call Roam API
    const roamResponse = await fetch(
      `${ROAM_API_BASE_URL}/v1/orders/create`,
      {
        method: 'POST',
        headers: {
          'X-API-Key': ROAM_API_KEY!,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          idempotencyKey: `order-${orderId}`,
          products
        })
      }
    )
    
    const roamData = await roamResponse.json()
    
    console.log('Roam API response status:', roamResponse.status)
    console.log('Roam API response:', JSON.stringify(roamData, null, 2))
    
    if (!roamData.success) {
      throw new Error(`Roam API error: ${JSON.stringify(roamData)}`)
    }
    
    const roamOrder = roamData.data.order
    
    console.log('Roam order created:', roamOrder.orderId)
    
    // 4. Update order with Roam data
    const { error: updateError } = await supabase
      .from('orders')
      .update({
        roam_order_id: roamOrder.orderId,
        roam_transaction_ref: roamOrder.transactionReference,
        roam_status: roamOrder.status,
        roam_items_status: roamOrder.items,
        estimated_fulfillment_time: roamOrder.estimatedFulfillmentTime,
        idempotency_key: roamOrder.idempotencyKey,
        status: 'processing',
        updated_at: new Date().toISOString()
      })
      .eq('id', orderId)
    
    if (updateError) {
      console.error('Error updating order:', updateError)
      throw new Error(`Failed to update order: ${updateError.message}`)
    }
    
    console.log('Order updated successfully')
    
    return new Response(
      JSON.stringify({ 
        success: true, 
        roamOrderId: roamOrder.orderId,
        estimatedFulfillment: roamOrder.estimatedFulfillmentTime,
        status: roamOrder.status
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
    
  } catch (error) {
    console.error('Roam order creation failed:', error)
    
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred'
    
    // Try to update order status to failed if we have orderId
    if (orderId && SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) {
      const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
      await supabase
        .from('orders')
        .update({
          status: 'failed',
          last_fulfillment_error: errorMessage,
          fulfillment_attempts: 1
        })
        .eq('id', orderId)
        .then(({ error: updateError }) => {
          if (updateError) {
            console.error('Failed to update order status:', updateError)
          }
        })
    }
    
    return new Response(
      JSON.stringify({ 
        success: false,
        error: errorMessage 
      }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )
  }
})
