import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.76.1'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface RoamOrderResponse {
  success: boolean
  data: {
    order: {
      orderId: string
      status: string
      totalAmount: number
      currency: string
      createdAt: string
      updatedAt: string
      estimatedFulfillmentTime?: string
      idempotencyKey?: string
      balanceBefore?: number
      balanceAfter?: number
      fulfillmentAttempts?: number
      items: Array<{
        productCode: string
        productName: string
        region: string
        dataAmount: number
        dataUnit: string
        duration: number
        durationUnit: string
        quantity: number
        unitPrice: number
        totalPrice: number
        status: string
        esimProfiles: Array<{
          iccid: string
          displayId: string
          status: string
          qrCodeUrl: string
          activationCode: string
          dataRemaining: number
          expiresAt: string
        }>
      }>
    }
  }
}

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    console.log('🔍 Get Order API called')
    
    // Parse request body
    const { orderId, roamOrderId } = await req.json()
    console.log('📥 Request params:', { orderId, roamOrderId })

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    // If database order ID provided, get roam_order_id
    let finalRoamOrderId = roamOrderId
    
    if (orderId && !roamOrderId) {
      console.log('🔍 Looking up roam_order_id from database...')
      const { data: order, error: findError } = await supabase
        .from('orders')
        .select('roam_order_id')
        .eq('id', orderId)
        .maybeSingle()

      if (findError || !order) {
        console.error('❌ Order not found:', findError)
        return new Response(
          JSON.stringify({ success: false, error: 'Order not found' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      finalRoamOrderId = order.roam_order_id
    }

    if (!finalRoamOrderId) {
      return new Response(
        JSON.stringify({ success: false, error: 'Missing roam_order_id' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log('📞 Calling Roam API for order:', finalRoamOrderId)

    // Call Roam API
    const roamApiKey = Deno.env.get('ROAM_API_KEY')!
    const roamApiBaseUrl = 'https://ujdklmbaipwtqobrvban.supabase.co/functions/v1/api-gateway'
    
    const response = await fetch(`${roamApiBaseUrl}/v1/orders/${finalRoamOrderId}`, {
      method: 'GET',
      headers: {
        'X-API-Key': roamApiKey,
        'Content-Type': 'application/json'
      }
    })

    if (!response.ok) {
      const errorText = await response.text()
      console.error('❌ Roam API error:', response.status, errorText)
      return new Response(
        JSON.stringify({ 
          success: false, 
          error: `Roam API error: ${response.status}`,
          details: errorText
        }),
        { status: response.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const orderData: RoamOrderResponse = await response.json()
    console.log('✅ Roam API response:', JSON.stringify(orderData, null, 2))

    if (!orderData.success || !orderData.data?.order) {
      console.error('❌ Invalid response structure')
      return new Response(
        JSON.stringify({ success: false, error: 'Invalid response from Roam API' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Transform data for database
    const esimActivationCodes = []
    const esimQrCodes = []

    for (const item of orderData.data.order.items) {
      if (item.esimProfiles && item.esimProfiles.length > 0) {
        for (const profile of item.esimProfiles) {
          esimActivationCodes.push({
            iccid: profile.iccid,
            display_id: profile.displayId,
            activation_code: profile.activationCode,
            product_code: item.productCode,
            product_name: item.productName,
            status: profile.status,
            data_remaining: profile.dataRemaining,
            expires_at: profile.expiresAt
          })
          
          esimQrCodes.push({
            iccid: profile.iccid,
            display_id: profile.displayId,
            qr_code_url: profile.qrCodeUrl,
            product_code: item.productCode
          })
        }
      }
    }

    console.log('✅ Transformed eSIM data:', {
      activationCodesCount: esimActivationCodes.length,
      qrCodesCount: esimQrCodes.length
    })

    return new Response(
      JSON.stringify({
        success: true,
        orderData: orderData.data.order,
        esimActivationCodes,
        esimQrCodes
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error) {
    console.error('❌ Get Order error:', error)
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown error' 
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
