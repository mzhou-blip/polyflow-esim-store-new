import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.76.1'
import { syncEsimProfilesFromRoam } from '../_shared/sync-esim-profiles.ts'
import { determineStatus } from '../_shared/esim-utils.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const ROAM_API_KEY = Deno.env.get('ROAM_API_KEY')!
const ROAM_API_BASE = 'https://ujdklmbaipwtqobrvban.supabase.co/functions/v1/api-gateway'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    // Authenticate user
    const authHeader = req.headers.get('authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ success: false, error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    
    const userSupabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } }
    })
    
    const { data: { user }, error: userError } = await userSupabase.auth.getUser()
    if (userError || !user) {
      return new Response(JSON.stringify({ success: false, error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey)
    
    let migrated = 0
    let refreshed = 0
    let skipped = 0
    let failed = 0

    // PHASE 1: UNIVERSAL DISCREPANCY DETECTION
    console.log('🔍 Phase 1: Detecting missing eSIMs...')
    
    // Get all completed orders with roam_order_id
    const { data: completedOrders, error: ordersError } = await supabase
      .from('orders')
      .select('*')
      .eq('user_id', user.id)
      .eq('status', 'completed')
      .not('roam_order_id', 'is', null)
    
    if (!ordersError && completedOrders && completedOrders.length > 0) {
      console.log(`📦 Found ${completedOrders.length} completed orders`)
      
      // For each order, check if esim_profiles count matches expected count
      for (const order of completedOrders) {
        try {
          // Count existing eSIM profiles for this order
          const { count: profileCount } = await supabase
            .from('esim_profiles')
            .select('*', { count: 'exact', head: true })
            .eq('order_id', order.id)
          
          // Calculate expected count from order.items JSONB
          let expectedCount = 0
          if (order.items && Array.isArray(order.items)) {
            for (const item of order.items) {
              expectedCount += item.quantity || 0
            }
          }
          
          console.log(`📊 Order ${order.id}: ${profileCount} profiles exist, ${expectedCount} expected`)
          
          // If discrepancy detected, sync from Roam
          if (profileCount === null || profileCount < expectedCount) {
            console.log(`🔄 Discrepancy detected! Syncing from Roam...`)
            
            const syncResult = await syncEsimProfilesFromRoam(
              order.roam_order_id,
              order.id,
              order.user_id
            )
            
            if (syncResult.success) {
              migrated += syncResult.synced
              skipped += syncResult.skipped
              failed += syncResult.failed
              
              // Mark order as migrated
              await supabase
                .from('orders')
                .update({ migrated_to_profiles: true })
                .eq('id', order.id)
            } else {
              console.error(`❌ Failed to sync order ${order.id}:`, syncResult.error)
              failed++
            }
          } else {
            console.log(`✅ Order ${order.id} is in sync`)
          }
        } catch (orderError) {
          console.error(`❌ Error checking order ${order.id}:`, orderError)
          failed++
        }
      }
    }

    // PHASE 2: STATUS REFRESH
    console.log('🔄 Phase 2: Refreshing eSIM status...')
    
    const { data: existingProfiles, error: profilesError } = await supabase
      .from('esim_profiles')
      .select('*')
      .eq('user_id', user.id)
    
    if (!profilesError && existingProfiles) {
      console.log(`📱 Found ${existingProfiles.length} eSIMs to refresh`)
      
      for (const profile of existingProfiles) {
        try {
          // Check rate limit (5 minutes)
          if (profile.last_synced_at) {
            const lastSync = new Date(profile.last_synced_at).getTime()
            const now = Date.now()
            const minutesSinceSync = (now - lastSync) / 1000 / 60
            
            if (minutesSinceSync < 5) {
              console.log(`⏭️ Skipping ${profile.iccid} - synced ${Math.floor(minutesSinceSync)}m ago`)
              skipped++
              continue
            }
          }
          
          // Call Roam API to get eSIM status
          const roamResponse = await fetch(
            `${ROAM_API_BASE}/v1/esims/${profile.iccid}`,
            {
              headers: {
                'X-API-Key': ROAM_API_KEY,
                'Content-Type': 'application/json'
              }
            }
          )
          
          if (!roamResponse.ok) {
            console.error(`❌ Roam API error for ${profile.iccid}: ${roamResponse.status}`)
            failed++
            continue
          }
          
          const roamData = await roamResponse.json()
          
          if (!roamData.success || !roamData.data?.esim) {
            console.error(`❌ Invalid response for ${profile.iccid}`)
            failed++
            continue
          }
          
          const esim = roamData.data.esim
          
          // Update profile with latest data
          const newStatus = determineStatus(
            esim.status,
            esim.activatedAt,
            esim.expiresAt,
            esim.dataRemaining
          )
          
          const { error: updateError } = await supabase
            .from('esim_profiles')
            .update({
              status: newStatus,
              roam_status: esim.status,
              data_remaining_bytes: esim.dataRemaining || null,
              activated_at: esim.activatedAt || profile.activated_at,
              expires_at: esim.expiresAt || profile.expires_at,
              last_synced_at: new Date().toISOString()
            })
            .eq('id', profile.id)
          
          if (updateError) {
            console.error('❌ Error updating profile:', updateError)
            failed++
          } else {
            console.log('✅ Refreshed:', profile.iccid)
            refreshed++
          }
        } catch (profileError) {
          console.error(`❌ Error refreshing ${profile.iccid}:`, profileError)
          failed++
        }
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        summary: { migrated, refreshed, skipped, failed }
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )

  } catch (error) {
    console.error('❌ Sync error:', error)
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown error' 
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )
  }
})
