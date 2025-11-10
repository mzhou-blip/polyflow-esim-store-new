/**
 * Add eSIM data as Shopify order metafields for customer email display
 * Metafields are accessible in Shopify email templates via Liquid syntax
 */

interface MetafieldResult {
  success: boolean
  error?: string
}

/**
 * Helper function to make GraphQL requests to Shopify Admin API
 */
async function shopifyGraphQL(query: string, variables: any = {}) {
  const SHOPIFY_STORE_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN')
  const SHOPIFY_ADMIN_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN')
  
  const response = await fetch(
    `https://${SHOPIFY_STORE_DOMAIN}/admin/api/2025-07/graphql.json`,
    {
      method: 'POST',
      headers: {
        'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN!,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ query, variables })
    }
  )
  
  const data = await response.json()
  
  if (data.errors) {
    throw new Error(`GraphQL Error: ${JSON.stringify(data.errors)}`)
  }
  
  return data
}

export async function addESimOrderMetafields(
  supabaseClient: any,
  orderId: string,
  shopifyOrderId: string
): Promise<MetafieldResult> {
  try {
    console.log('📱 Fetching eSIM profiles to add as order metafields...')
    
    const { data: esimProfiles, error: esimError } = await supabaseClient
      .from('esim_profiles')
      .select('*')
      .eq('order_id', orderId)

    if (esimError || !esimProfiles || esimProfiles.length === 0) {
      console.warn('⚠️ No eSIM profiles found for metafields')
      return { 
        success: false, 
        error: 'No eSIM profiles found' 
      }
    }

    console.log(`📱 Found ${esimProfiles.length} eSIM profile(s)`)
    
    // Handle single eSIM (most common case)
    if (esimProfiles.length === 1) {
      const profile = esimProfiles[0]
      
      const instructions = `
<h3>📱 eSIM Activation Instructions</h3>
<p><strong>Region:</strong> ${profile.region}</p>
<p><strong>Data Plan:</strong> ${profile.data_amount} ${profile.data_unit} valid for ${profile.duration_amount} ${profile.duration_unit}${profile.duration_amount > 1 ? 's' : ''}</p>

<h4>iOS:</h4>
<ol>
<li>Go to <strong>Settings → Cellular</strong></li>
<li>Tap <strong>Add eSIM</strong></li>
<li>Scan the QR code below or use activation code</li>
<li>Follow on-screen instructions</li>
</ol>

<h4>Android:</h4>
<ol>
<li>Go to <strong>Settings → Network & Internet</strong></li>
<li>Tap <strong>Mobile Network → Add eSIM</strong></li>
<li>Scan QR code or enter activation code manually</li>
</ol>

<p><strong>ICCID:</strong> ${profile.iccid}</p>
<p><strong>Activation Code:</strong></p>
<pre style="background: #f5f5f5; padding: 10px; overflow-wrap: break-word; white-space: pre-wrap;">${profile.lpa_string}</pre>
${profile.smdp_address ? `<p><strong>SM-DP+ Address:</strong> ${profile.smdp_address}</p>` : ''}
${profile.ios_activation_code ? `<p><strong>iOS Code:</strong> ${profile.ios_activation_code}</p>` : ''}
      `.trim()
      
      const metafields = [
        {
          namespace: "custom",
          key: "esim_qr_code_url",
          value: profile.qr_code_url || '',
          type: "url"
        },
        {
          namespace: "custom",
          key: "esim_iccid",
          value: profile.iccid,
          type: "single_line_text_field"
        },
        {
          namespace: "custom",
          key: "esim_lpa_string",
          value: profile.lpa_string,
          type: "multi_line_text_field"
        },
        {
          namespace: "custom",
          key: "esim_product_info",
          value: JSON.stringify({
            title: profile.product_title,
            region: profile.region,
            data: `${profile.data_amount} ${profile.data_unit}`,
            duration: `${profile.duration_amount} ${profile.duration_unit}${profile.duration_amount > 1 ? 's' : ''}`,
            status: profile.status
          }),
          type: "json"
        },
        {
          namespace: "custom",
          key: "esim_instructions",
          value: instructions,
          type: "multi_line_text_field"
        }
      ]
      
      const graphqlOrderId = `gid://shopify/Order/${shopifyOrderId}`
      
      const updateMutation = `
        mutation OrderUpdate($input: OrderInput!) {
          orderUpdate(input: $input) {
            order {
              id
              metafields(first: 10) {
                nodes {
                  namespace
                  key
                  value
                }
              }
            }
            userErrors {
              field
              message
            }
          }
        }
      `
      
      const updateInput = {
        input: {
          id: graphqlOrderId,
          metafields: metafields
        }
      }
      
      const result = await shopifyGraphQL(updateMutation, updateInput)
      
      if (result.data?.orderUpdate?.userErrors?.length > 0) {
        const errors = result.data.orderUpdate.userErrors.map((e: any) => e.message).join(', ')
        console.error('❌ Failed to add metafields:', errors)
        return { success: false, error: errors }
      }
      
      console.log('✅ eSIM metafields added to Shopify order successfully')
      return { success: true }
      
    } else {
      // Handle multiple eSIMs - store as JSON array
      const esimData = esimProfiles.map((profile: any) => ({
        product_title: profile.product_title,
        region: profile.region,
        iccid: profile.iccid,
        qr_code_url: profile.qr_code_url,
        lpa_string: profile.lpa_string,
        data: `${profile.data_amount} ${profile.data_unit}`,
        duration: `${profile.duration_amount} ${profile.duration_unit}${profile.duration_amount > 1 ? 's' : ''}`,
        status: profile.status
      }))
      
      const graphqlOrderId = `gid://shopify/Order/${shopifyOrderId}`
      
      const updateMutation = `
        mutation OrderUpdate($input: OrderInput!) {
          orderUpdate(input: $input) {
            order {
              id
              metafields(first: 10) {
                nodes {
                  namespace
                  key
                  value
                }
              }
            }
            userErrors {
              field
              message
            }
          }
        }
      `
      
      const updateInput = {
        input: {
          id: graphqlOrderId,
          metafields: [
            {
              namespace: "custom",
              key: "esim_profiles",
              value: JSON.stringify(esimData),
              type: "json"
            }
          ]
        }
      }
      
      const result = await shopifyGraphQL(updateMutation, updateInput)
      
      if (result.data?.orderUpdate?.userErrors?.length > 0) {
        const errors = result.data.orderUpdate.userErrors.map((e: any) => e.message).join(', ')
        console.error('❌ Failed to add metafields:', errors)
        return { success: false, error: errors }
      }
      
      console.log(`✅ ${esimProfiles.length} eSIM profiles added as metafield array`)
      return { success: true }
    }
    
  } catch (error) {
    console.error('❌ Exception adding eSIM metafields:', error)
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error' 
    }
  }
}
