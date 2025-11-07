import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.76.1'
import { parseLPA, parseProductCode, determineStatus } from './esim-utils.ts'

interface SyncResult {
  success: boolean
  synced: number
  skipped: number
  failed: number
  error?: string
}

/**
 * Universal function to sync eSIM profiles from Roam API to esim_profiles table
 * This is idempotent - safe to call multiple times
 * 
 * @param roamOrderId - The Roam order ID to fetch from API
 * @param orderId - Our database order ID
 * @param userId - User ID who owns the order
 * @returns SyncResult with counts of synced/skipped/failed
 */
export async function syncEsimProfilesFromRoam(
  roamOrderId: string,
  orderId: string,
  userId: string
): Promise<SyncResult> {
  const result: SyncResult = {
    success: false,
    synced: 0,
    skipped: 0,
    failed: 0
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    const roamApiKey = Deno.env.get('ROAM_API_KEY')!
    const roamApiBaseUrl = 'https://ujdklmbaipwtqobrvban.supabase.co/functions/v1/api-gateway'

    console.log(`🔄 Syncing eSIMs for Roam order: ${roamOrderId}`)

    // Call Roam API
    const response = await fetch(`${roamApiBaseUrl}/v1/orders/${roamOrderId}`, {
      method: 'GET',
      headers: {
        'X-API-Key': roamApiKey,
        'Content-Type': 'application/json'
      }
    })

    if (!response.ok) {
      const errorText = await response.text()
      console.error(`❌ Roam API error: ${response.status}`, errorText)
      result.error = `Roam API error: ${response.status}`
      return result
    }

    const roamData = await response.json()

    if (!roamData.success || !roamData.data?.order) {
      console.error('❌ Invalid Roam API response structure')
      result.error = 'Invalid response from Roam API'
      return result
    }

    const order = roamData.data.order

    // Get order details from our database
    const { data: dbOrder } = await supabase
      .from('orders')
      .select('created_at')
      .eq('id', orderId)
      .single()

    if (!order.items || !Array.isArray(order.items)) {
      console.warn('⚠️ No items in Roam order')
      result.success = true
      return result
    }

    // Process each item and its eSIM profiles
    for (const item of order.items) {
      const esimProfiles = item.esimProfiles || []

      if (esimProfiles.length === 0) {
        console.warn(`⚠️ No eSIM profiles in item: ${item.productCode}`)
        continue
      }

      for (const profile of esimProfiles) {
        try {
          // Validate required fields
          if (!profile.iccid || !profile.activationCode) {
            console.warn('⚠️ Skipping profile - missing ICCID or activation code')
            result.skipped++
            continue
          }

          // Parse LPA string
          const lpaData = parseLPA(profile.activationCode)

          // Parse product code
          const productCode = item.productCode || ''
          const parsedProduct = parseProductCode(productCode)

          // Determine status
          const status = determineStatus(
            profile.status,
            profile.activatedAt,
            profile.expiresAt,
            profile.dataRemaining
          )

          // Prepare eSIM profile data
          const esimProfileData = {
            user_id: userId,
            order_id: orderId,
            product_title: item.productName || 'eSIM Plan',
            product_code: productCode,
            region: parsedProduct?.regionCode || 'UNKNOWN',
            region_code: parsedProduct?.regionCode || null,
            data_amount: parsedProduct?.dataAmount || item.dataAmount || 0,
            data_unit: parsedProduct?.dataUnit || 'MB',
            duration_amount: parsedProduct?.durationAmount || item.duration || 0,
            duration_unit: parsedProduct?.durationUnit || item.durationUnit || 'DAY',
            price_amount: item.unitPrice || 0,
            price_currency: order.currency || 'USD',
            status,
            roam_status: profile.status,
            iccid: profile.iccid,
            lpa_string: profile.activationCode,
            smdp_address: lpaData.smdpAddress || null,
            ios_activation_code: lpaData.iosActivationCode || null,
            qr_code_url: profile.qrCodeUrl || null,
            display_id: profile.displayId || profile.iccid.slice(-8),
            data_remaining_bytes: profile.dataRemaining || null,
            usage_data: null,
            purchased_at: dbOrder?.created_at || new Date().toISOString(),
            activated_at: profile.activatedAt || null,
            expires_at: profile.expiresAt || null,
            last_synced_at: new Date().toISOString(),
          }

          // UPSERT - idempotent, prevents duplicates
          const { error: upsertError } = await supabase
            .from('esim_profiles')
            .upsert(esimProfileData, {
              onConflict: 'iccid',
              ignoreDuplicates: false // Update if exists
            })

          if (upsertError) {
            console.error(`❌ Error upserting eSIM ${profile.iccid}:`, upsertError)
            result.failed++
          } else {
            console.log(`✅ Synced eSIM: ${profile.iccid}`)
            result.synced++
          }
        } catch (profileError) {
          console.error('❌ Error processing profile:', profileError)
          result.failed++
        }
      }
    }

    result.success = true
    return result

  } catch (error) {
    console.error('❌ Sync error:', error)
    result.error = error instanceof Error ? error.message : 'Unknown error'
    return result
  }
}
