import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.76.1'
import { syncEsimProfilesFromRoam } from '../_shared/sync-esim-profiles.ts'
import { refreshSingleEsim } from '../_shared/refresh-single-esim.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}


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

    // PHASE 2: STATUS REFRESH (using shared function)
    console.log('🔄 Phase 2: Refreshing eSIM status...')
    
    const { data: existingProfiles, error: profilesError } = await supabase
      .from('esim_profiles')
      .select('*')
      .eq('user_id', user.id)
    
    if (!profilesError && existingProfiles) {
      console.log(`📱 Found ${existingProfiles.length} eSIMs to refresh`)
      
      for (const profile of existingProfiles) {
        const result = await refreshSingleEsim(supabase, profile, {
          skipRateLimit: false,
          rateLimitMinutes: 5
        })

        if (result.success && !result.skipped) {
          console.log(`✅ Refreshed: ${result.iccid}`)
          refreshed++
        } else if (result.skipped) {
          console.log(`⏭️ ${result.skipReason}`)
          skipped++
        } else {
          console.error(`❌ Failed to refresh ${result.iccid}: ${result.error}`)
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
