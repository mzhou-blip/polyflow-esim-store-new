import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.76.1'
import { determineStatus } from '../_shared/esim-utils.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface RefreshRequest {
  esimProfileId?: string // Refresh specific eSIM
  refreshAll?: boolean   // Refresh all user's eSIMs
}

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const roamApiKey = Deno.env.get('ROAM_API_KEY')!
    
    // Get user from JWT
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Missing authorization header' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey, {
      global: { headers: { Authorization: authHeader } }
    })

    const { data: { user }, error: userError } = await supabase.auth.getUser()
    if (userError || !user) {
      console.error('❌ Auth error:', userError)
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const { esimProfileId, refreshAll }: RefreshRequest = await req.json()

    // Validate request
    if (!esimProfileId && !refreshAll) {
      return new Response(
        JSON.stringify({ error: 'Must provide either esimProfileId or refreshAll=true' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log('🔄 Refresh request:', { userId: user.id, esimProfileId, refreshAll })

    // Get eSIM profiles to refresh
    let query = supabase
      .from('esim_profiles')
      .select('*')
      .eq('user_id', user.id)

    if (esimProfileId) {
      query = query.eq('id', esimProfileId)
    }

    const { data: profiles, error: fetchError } = await query

    if (fetchError) {
      console.error('❌ Error fetching profiles:', fetchError)
      return new Response(
        JSON.stringify({ error: 'Failed to fetch eSIM profiles' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (!profiles || profiles.length === 0) {
      return new Response(
        JSON.stringify({ error: 'No eSIM profiles found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log(`📱 Found ${profiles.length} profile(s) to refresh`)

    const refreshResults = []

    // Refresh each profile
    for (const profile of profiles) {
      try {
        console.log(`🔍 Refreshing ICCID: ${profile.iccid}`)

        // Call Roam API to get latest eSIM status
        // Note: Adjust this endpoint based on actual Roam API documentation
        const roamResponse = await fetch(
          `https://api.roam.fyi/v1/esims/${profile.iccid}`,
          {
            method: 'GET',
            headers: {
              'Authorization': `Bearer ${roamApiKey}`,
              'Content-Type': 'application/json',
            },
          }
        )

        if (!roamResponse.ok) {
          console.error(`❌ Roam API error for ${profile.iccid}:`, roamResponse.status)
          refreshResults.push({
            id: profile.id,
            iccid: profile.iccid,
            success: false,
            error: `Roam API returned ${roamResponse.status}`,
          })
          continue
        }

        const roamData = await roamResponse.json()
        console.log(`✅ Got Roam data for ${profile.iccid}`)

        // Determine updated status
        const updatedStatus = determineStatus(
          roamData.status,
          roamData.activatedAt,
          roamData.expiresAt,
          roamData.dataRemainingBytes
        )

        // Update profile in database
        const { error: updateError } = await supabase
          .from('esim_profiles')
          .update({
            status: updatedStatus,
            roam_status: roamData.status,
            data_remaining_bytes: roamData.dataRemainingBytes || null,
            usage_data: roamData.usageData || null,
            activated_at: roamData.activatedAt || profile.activated_at,
            expires_at: roamData.expiresAt || profile.expires_at,
            last_synced_at: new Date().toISOString(),
          })
          .eq('id', profile.id)

        if (updateError) {
          console.error(`❌ Error updating profile ${profile.id}:`, updateError)
          refreshResults.push({
            id: profile.id,
            iccid: profile.iccid,
            success: false,
            error: 'Database update failed',
          })
        } else {
          console.log(`✅ Updated profile ${profile.id}`)
          refreshResults.push({
            id: profile.id,
            iccid: profile.iccid,
            success: true,
            status: updatedStatus,
          })
        }
      } catch (error) {
        console.error(`❌ Error refreshing ${profile.iccid}:`, error)
        refreshResults.push({
          id: profile.id,
          iccid: profile.iccid,
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        })
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        refreshed: refreshResults.filter(r => r.success).length,
        failed: refreshResults.filter(r => !r.success).length,
        results: refreshResults,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  } catch (error) {
    console.error('❌ Refresh error:', error)
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  }
})
