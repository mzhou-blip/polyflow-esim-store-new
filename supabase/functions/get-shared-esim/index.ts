import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.76.1'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface GetSharedRequest {
  shareToken: string
}

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    const { shareToken }: GetSharedRequest = await req.json()

    if (!shareToken) {
      return new Response(
        JSON.stringify({ error: 'shareToken is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log('🔍 Looking up share token:', shareToken.substring(0, 10) + '...')

    // Find share by token
    const { data: share, error: shareError } = await supabase
      .from('esim_shares')
      .select('*, esim_profiles(*)')
      .eq('share_token', shareToken)
      .maybeSingle()

    if (shareError) {
      console.error('❌ Error finding share:', shareError)
      return new Response(
        JSON.stringify({ error: 'Failed to lookup share' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (!share) {
      console.warn('⚠️ Share not found')
      return new Response(
        JSON.stringify({ error: 'Share not found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Check if share has expired
    if (new Date(share.expires_at) < new Date()) {
      console.warn('⚠️ Share has expired')
      return new Response(
        JSON.stringify({ error: 'This share link has expired' }),
        { status: 410, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log('✅ Valid share found:', share.id)

    // Update access count and last accessed time
    await supabase
      .from('esim_shares')
      .update({
        access_count: (share.access_count || 0) + 1,
        last_accessed_at: new Date().toISOString(),
      })
      .eq('id', share.id)

    // Return eSIM profile data (without sensitive user info)
    const profile = share.esim_profiles

    return new Response(
      JSON.stringify({
        success: true,
        profile: {
          productTitle: profile.product_title,
          productCode: profile.product_code,
          region: profile.region,
          regionCode: profile.region_code,
          dataAmount: profile.data_amount,
          dataUnit: profile.data_unit,
          durationAmount: profile.duration_amount,
          durationUnit: profile.duration_unit,
          status: profile.status,
          iccid: profile.iccid,
          lpaString: profile.lpa_string,
          smdpAddress: profile.smdp_address,
          iosActivationCode: profile.ios_activation_code,
          qrCodeUrl: profile.qr_code_url,
          displayId: profile.display_id,
          dataRemainingBytes: profile.data_remaining_bytes,
          activatedAt: profile.activated_at,
          expiresAt: profile.expires_at,
        },
        share: {
          expiresAt: share.expires_at,
          accessCount: share.access_count + 1,
        },
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  } catch (error) {
    console.error('❌ Get shared eSIM error:', error)
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  }
})
