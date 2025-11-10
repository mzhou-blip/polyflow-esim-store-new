import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.76.1'
import { updateShopifyOrderNote } from '../_shared/update-shopify-order-note.ts'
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
    // Get Supabase environment variables
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

    // Authenticate user
    const authHeader = req.headers.get('authorization')
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Missing authorization header' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } }
    })

    const { data: { user }, error: userError } = await supabase.auth.getUser()
    if (userError || !user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Check if user is admin
    const { data: roles } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)

    const isAdmin = roles?.some(r => r.role === 'admin')
    if (!isAdmin) {
      return new Response(
        JSON.stringify({ error: 'Admin access required' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Get orderId from request body
    const { orderId } = await req.json()
    if (!orderId) {
      return new Response(
        JSON.stringify({ error: 'Missing orderId' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log('🔧 Admin repair requested for order:', orderId)

    // Load order with service role (bypass RLS)
    const serviceSupabase = createClient(supabaseUrl, supabaseServiceRoleKey)
    
    const { data: order, error: orderError } = await serviceSupabase
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .single()

    if (orderError || !order) {
      console.error('❌ Order not found:', orderError)
      return new Response(
        JSON.stringify({ error: 'Order not found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (!order.shopify_order_id) {
      return new Response(
        JSON.stringify({ error: 'Order has no Shopify order ID' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log('📝 Updating Shopify order note with eSIM data...')
    const noteResult = await updateShopifyOrderNote(
      serviceSupabase,
      order.id,
      order.shopify_order_id
    )

    if (!noteResult.success) {
      console.error('⚠️ Note update failed:', noteResult.error)
      // Continue to fulfillment anyway
    }

    console.log('📦 Attempting fulfillment with comprehensive FO-first approach...')
    const fulfillResult = await fulfillShopifyOrder(
      order.shopify_order_id,
      order.items,
      order.id,
      serviceSupabase
    )

    console.log('📊 Fulfillment result:', {
      success: fulfillResult.success,
      fulfillmentId: fulfillResult.fulfillmentId,
      error: fulfillResult.error,
      errorType: fulfillResult.errorType,
      orderId: order.id,
      shopifyOrderId: order.shopify_order_id
    })

    if (!fulfillResult.success) {
      console.error('❌ Fulfillment failed:', fulfillResult.error)
      
      // Map error types to appropriate HTTP status codes
      let statusCode = 500
      let userMessage = fulfillResult.error || 'Fulfillment failed'
      
      switch (fulfillResult.errorType) {
        case 'digital_items':
        case 'zero_quantity':
          statusCode = 422 // Unprocessable Entity - configuration issue
          break
        case 'canceled':
          statusCode = 409 // Conflict - order state prevents fulfillment
          break
        case 'already_fulfilled':
          statusCode = 200 // Actually success
          break
        case 'config_error':
          statusCode = 400 // Bad Request - missing config
          userMessage = `Configuration error: ${fulfillResult.error}`
          break
        case 'api_error':
        default:
          statusCode = 502 // Bad Gateway - Shopify API issue
          break
      }
      
      // Update order with precise error
      await serviceSupabase
        .from('orders')
        .update({
          last_fulfillment_error: fulfillResult.error || 'Unknown error',
          updated_at: new Date().toISOString()
        })
        .eq('id', order.id)

      // If already fulfilled, return success
      if (fulfillResult.errorType === 'already_fulfilled') {
        return new Response(
          JSON.stringify({ 
            success: true,
            message: 'Order already fulfilled'
          }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      return new Response(
        JSON.stringify({ 
          error: userMessage,
          errorType: fulfillResult.errorType,
          details: 'Check the error message for specific remediation steps. View backend logs for full diagnostics.'
        }),
        { status: statusCode, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Update order status on success
    await serviceSupabase
      .from('orders')
      .update({
        fulfillment_status: 'fulfilled',
        last_fulfillment_error: null,
        updated_at: new Date().toISOString()
      })
      .eq('id', order.id)

    console.log('✅ Order repair completed successfully')

    return new Response(
      JSON.stringify({ 
        success: true,
        message: 'Order fulfillment repaired successfully',
        fulfillmentId: fulfillResult.fulfillmentId
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error) {
    console.error('❌ Repair function error:', error)
    return new Response(
      JSON.stringify({ 
        error: error instanceof Error ? error.message : 'Unknown error' 
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
