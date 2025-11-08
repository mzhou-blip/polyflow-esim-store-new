import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.76.1'
import { getEsimStatus } from './roam-api-client.ts'

interface RefreshResult {
  success: boolean
  iccid: string
  profileId: string
  status?: string
  error?: string
  skipped?: boolean
  skipReason?: string
}

/**
 * Refresh a single eSIM profile from Roam API
 * This is the single source of truth for eSIM refresh logic
 * 
 * @param supabase - Supabase client (should have service role for updates)
 * @param profile - eSIM profile to refresh (must have id, iccid, last_synced_at)
 * @param options - Configuration options for rate limiting
 * @returns RefreshResult with success status and details
 */
export async function refreshSingleEsim(
  supabase: SupabaseClient,
  profile: {
    id: string
    iccid: string
    last_synced_at: string | null
    activated_at?: string | null
    expires_at?: string | null
  },
  options: {
    skipRateLimit?: boolean
    rateLimitMinutes?: number
  } = {}
): Promise<RefreshResult> {
  const { skipRateLimit = false, rateLimitMinutes = 5 } = options

  try {
    // Check rate limit
    if (!skipRateLimit && profile.last_synced_at) {
      const lastSync = new Date(profile.last_synced_at).getTime()
      const now = Date.now()
      const minutesSinceSync = (now - lastSync) / 1000 / 60

      if (minutesSinceSync < rateLimitMinutes) {
        return {
          success: true,
          iccid: profile.iccid,
          profileId: profile.id,
          skipped: true,
          skipReason: `Synced ${Math.floor(minutesSinceSync)}m ago (rate limit: ${rateLimitMinutes}m)`
        }
      }
    }

    console.log(`🔍 Refreshing eSIM: ${profile.iccid}`)

    // Call Roam API using shared client
    const roamResponseJson = await getEsimStatus(profile.iccid)

    // Validate response structure
    if (!roamResponseJson.data?.esim) {
      throw new Error('Invalid response structure from Roam API')
    }

    const esimData = roamResponseJson.data.esim
    console.log(`✅ Got Roam data for ${profile.iccid}:`, {
      status: esimData.status,
      dataRemaining: esimData.dataRemainingBytes,
      activated: esimData.activatedAt,
      expires: esimData.expiresAt
    })

    // Build comprehensive usage data object
    const usageData = {
      dataUsedBytes: esimData.dataUsedBytes,
      dataTotalBytes: esimData.dataTotalBytes,
      dataRemainingBytes: esimData.dataRemainingBytes,
      usagePercentage: esimData.usagePercentage,
      daysUntilExpiry: esimData.daysUntilExpiry,
      imsi: esimData.imsi,
      msisdn: esimData.msisdn,
      eid: esimData.eid,
      apn: esimData.apn,
      smdpStatus: esimData.smdpStatus,
      installationTime: esimData.installationTime,
      updatedAt: esimData.updatedAt,
      plans: esimData.plans
    }

    // Update profile with complete Roam data
    const { error: updateError } = await supabase
      .from('esim_profiles')
      .update({
        status: esimData.status,
        data_remaining_bytes: esimData.dataRemainingBytes || null,
        usage_data: usageData,
        activated_at: esimData.activatedAt || profile.activated_at,
        expires_at: esimData.expiresAt || profile.expires_at,
        last_synced_at: new Date().toISOString()
      })
      .eq('id', profile.id)

    if (updateError) {
      throw updateError
    }

    return {
      success: true,
      iccid: profile.iccid,
      profileId: profile.id,
      status: esimData.status
    }

  } catch (error) {
    console.error(`❌ Error refreshing ${profile.iccid}:`, error)
    return {
      success: false,
      iccid: profile.iccid,
      profileId: profile.id,
      error: error instanceof Error ? error.message : 'Unknown error'
    }
  }
}
