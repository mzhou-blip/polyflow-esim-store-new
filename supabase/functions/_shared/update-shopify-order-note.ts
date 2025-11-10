/**
 * Updates Shopify order note with eSIM installation data
 * Single source of truth for order note formatting across all fulfillment paths
 */
export async function updateShopifyOrderNote(
  supabaseClient: any,
  orderId: string,
  shopifyOrderId: string
): Promise<{ success: boolean; error?: string }> {
  const SHOPIFY_STORE_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN')
  const SHOPIFY_ADMIN_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN')
  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')

  if (!SHOPIFY_STORE_DOMAIN || !SHOPIFY_ADMIN_TOKEN) {
    return {
      success: false,
      error: 'Missing Shopify credentials'
    }
  }

  try {
    console.log('📱 Fetching eSIM profiles for order note...')
    
    // Fetch all eSIM profiles for this order
    const { data: esimProfiles, error: esimError } = await supabaseClient
      .from('esim_profiles')
      .select('*')
      .eq('order_id', orderId)

    if (esimError) {
      console.error('❌ Error fetching eSIM profiles:', esimError)
      return {
        success: false,
        error: `Failed to fetch eSIM profiles: ${esimError.message}`
      }
    }

    if (!esimProfiles || esimProfiles.length === 0) {
      console.warn('⚠️ No eSIM profiles found for order')
      return {
        success: false,
        error: 'No eSIM profiles found'
      }
    }

    console.log(`📱 Found ${esimProfiles.length} eSIM profile(s)`)
    
    // Format each eSIM profile for the order note
    const esimNoteLines = esimProfiles.map((profile: any, index: number) => {
      return `
━━━━━━━━━━━━━━━━━━━━
eSIM ${index + 1}: ${profile.product_title}
━━━━━━━━━━━━━━━━━━━━

📍 Region: ${profile.region}
📊 Status: ${profile.status}
🆔 ICCID: ${profile.iccid}

📦 Data Plan:
   • ${profile.data_amount} ${profile.data_unit}
   • Valid for ${profile.duration_amount} ${profile.duration_unit}${profile.duration_amount > 1 ? 's' : ''}

📱 Installation:
   • QR Code: ${profile.qr_code_url || 'Generating...'}
   • Activation: ${profile.lpa_string}

🔗 View Full Details:
   ${SUPABASE_URL?.replace('/rest/v1', '') || ''}/esim/${profile.id}

${profile.smdp_address ? `📡 SM-DP+ Address: ${profile.smdp_address}` : ''}
${profile.ios_activation_code ? `🍎 iOS Code: ${profile.ios_activation_code}` : ''}
      `.trim()
    })

    // Build complete order note with installation instructions
    const fullNote = `
🎉 Your eSIM${esimProfiles.length > 1 ? 's are' : ' is'} Ready!

${esimNoteLines.join('\n\n')}

━━━━━━━━━━━━━━━━━━━━
📲 Installation Instructions:

iOS:
1. Settings → Cellular → Add eSIM
2. Scan QR code or enter details manually
3. Follow on-screen setup

Android:
1. Settings → Network & Internet
2. Mobile Network → Add eSIM
3. Scan QR code or enter LPA string

Need help? View detailed instructions at your order page.
    `.trim()

    // Update Shopify order note via Admin API
    console.log('📝 Updating Shopify order note...')
    
    const response = await fetch(
      `https://${SHOPIFY_STORE_DOMAIN}/admin/api/2025-01/orders/${shopifyOrderId}.json`,
      {
        method: 'PUT',
        headers: {
          'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          order: {
            note: fullNote
          }
        })
      }
    )

    if (!response.ok) {
      const errorText = await response.text()
      console.error('❌ Failed to update Shopify order note:', errorText)
      return {
        success: false,
        error: `Shopify API error: ${response.status} - ${errorText}`
      }
    }

    console.log('✅ Shopify order note updated successfully')
    return { success: true }

  } catch (error) {
    console.error('❌ Exception updating order note:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }
  }
}
