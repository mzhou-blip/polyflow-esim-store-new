import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.76.1'
import { fulfillShopifyOrder } from '../_shared/shopify-fulfillment.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    console.log('🔧 Manual fulfillment triggered')
    
    // Get user from JWT token
    const authHeader = req.headers.get('authorization')
    if (!authHeader) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    
    // Create client with user's token for authorization
    const userSupabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } }
    })
    
    const { data: { user }, error: userError } = await userSupabase.auth.getUser()
    if (userError || !user) {
      console.error('❌ Invalid user token:', userError)
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
    
    console.log('👤 User ID:', user.id)
    
    // Parse request body
    const { orderId } = await req.json()
    console.log('📥 Order ID:', orderId)

    if (!orderId) {
      return new Response(
        JSON.stringify({ success: false, error: 'Missing orderId parameter' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Use service role key for database operations
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    // Get order from database
    console.log('🔍 Fetching order from database...')
    const { data: order, error: findError } = await supabase
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .maybeSingle()

    if (findError || !order) {
      console.error('❌ Order not found:', findError)
      return new Response(
        JSON.stringify({ success: false, error: 'Order not found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Authorization: User can only check their own orders
    if (order.user_id !== user.id) {
      console.error('❌ Unauthorized: User trying to access another user\'s order')
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Rate limiting: Check if user checked too recently
    if (order.last_manual_check_at) {
      const lastCheckTime = new Date(order.last_manual_check_at).getTime()
      const now = Date.now()
      const timeSinceLastCheck = (now - lastCheckTime) / 1000 // seconds
      
      if (timeSinceLastCheck < 20) {
        const waitTime = Math.ceil(20 - timeSinceLastCheck)
        console.log(`⏱️ Rate limit: User must wait ${waitTime} more seconds`)
        return new Response(
          JSON.stringify({ 
            success: false, 
            error: `Please wait ${waitTime} seconds before checking again`,
            rateLimited: true
          }),
          { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    }

    // Update last check timestamp
    await supabase
      .from('orders')
      .update({ last_manual_check_at: new Date().toISOString() })
      .eq('id', orderId)

    console.log('✅ Order found:', {
      id: order.id,
      roam_order_id: order.roam_order_id,
      status: order.status
    })

    if (!order.roam_order_id) {
      return new Response(
        JSON.stringify({ success: false, error: 'Order has no roam_order_id' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Call roam-get-order function
    console.log('📞 Calling roam-get-order function...')
    
    const { data: getOrderResult, error: getOrderError } = await supabase.functions.invoke(
      'roam-get-order',
      {
        body: { roamOrderId: order.roam_order_id }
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
      
      return new Response(
        JSON.stringify({ 
          success: false, 
          error: 'Failed to retrieve order from Roam API',
          details: getOrderError
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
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
      
      return new Response(
        JSON.stringify({ 
          success: false, 
          error: getOrderResult.error 
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log('✅ eSIM profiles retrieved successfully')

    // Update order with eSIM details
    const { data: updatedOrder, error: updateError } = await supabase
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
        roam_transaction_ref: getOrderResult.orderData.idempotencyKey,
        last_fulfillment_error: null // Clear any previous errors
      })
      .eq('id', order.id)
      .select()
      .single()

    if (updateError) {
      console.error('❌ Error updating order:', updateError)
      return new Response(
        JSON.stringify({ 
          success: false, 
          error: 'Failed to update order in database',
          details: updateError
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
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
        
        // Continue anyway - order is completed in our system
        await supabase
          .from('orders')
          .update({ 
            last_fulfillment_error: `Shopify fulfillment failed: ${fulfillmentResult.error}`,
            updated_at: new Date().toISOString()
          })
          .eq('id', order.id)
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Order fulfillment completed',
        order: {
          id: updatedOrder.id,
          status: updatedOrder.status,
          esim_count: getOrderResult.esimActivationCodes.length
        }
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error) {
    console.error('❌ Manual fulfillment error:', error)
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown error' 
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
