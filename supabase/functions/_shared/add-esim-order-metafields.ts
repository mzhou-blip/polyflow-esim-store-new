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
      
      // Simplified: Only store unique eSIM data
      // Product info is read from product metafields in email template
      // Instructions are built directly into email template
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
          key: "esim_activation_code",
          value: profile.lpa_string,
          type: "single_line_text_field"
        },
        {
          namespace: "custom",
          key: "internal_order_id",
          value: orderId,
          type: "single_line_text_field"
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
      console.log('📝 Internal order ID added:', orderId)
      return { success: true }
      
    } else {
      // Handle multiple eSIMs - store as simplified JSON array
      const esimData = esimProfiles.map((profile: any) => ({
        iccid: profile.iccid,
        qr_code_url: profile.qr_code_url,
        activation_code: profile.lpa_string,
        product_title: profile.product_title // For matching to line items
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
            },
            {
              namespace: "custom",
              key: "internal_order_id",
              value: orderId,
              type: "single_line_text_field"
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
      console.log('📝 Internal order ID added:', orderId)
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
