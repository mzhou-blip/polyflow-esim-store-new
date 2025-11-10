interface FulfillmentLineItem {
  id: number  // Shopify line_item_id as integer
  quantity: number
}

interface FulfillmentResult {
  success: boolean
  fulfillmentId?: string
  error?: string
}

/**
 * Fulfill a Shopify order using the REST Admin API
 * 
 * @param shopifyOrderId - Shopify's order ID (e.g., "5678901234")
 * @param orderItems - Array of items with line_item_id and quantity
 * @returns Fulfillment result with success status
 */
export async function fulfillShopifyOrder(
  shopifyOrderId: string,
  orderItems: Array<{ line_item_id: string; quantity: number }>
): Promise<FulfillmentResult> {
  const SHOPIFY_STORE_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN')
  const SHOPIFY_ADMIN_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN')
  
  if (!SHOPIFY_STORE_DOMAIN || !SHOPIFY_ADMIN_TOKEN) {
    console.error('❌ Missing Shopify credentials')
    return { 
      success: false, 
      error: 'Missing Shopify API credentials' 
    }
  }

  try {
    // Format line items for Shopify (REST API requires integer IDs)
    const lineItems: FulfillmentLineItem[] = orderItems.map(item => ({
      id: parseInt(item.line_item_id, 10),
      quantity: item.quantity
    }))

    console.log('📦 Creating Shopify fulfillment:', {
      order: shopifyOrderId,
      items: lineItems
    })

    // Call Shopify REST Admin API
    const fulfillmentPayload = {
      fulfillment: {
        line_items: lineItems,
        tracking_number: `ROAM-${Date.now()}`, // Unique tracking for digital delivery
        tracking_company: 'Digital Delivery',
        tracking_url: null,
        notify_customer: true // ✅ Send Shopify fulfillment email with eSIM data
      }
    }

    const response = await fetch(
      `https://${SHOPIFY_STORE_DOMAIN}/admin/api/2025-07/orders/${shopifyOrderId}/fulfillments.json`,
      {
        method: 'POST',
        headers: {
          'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify(fulfillmentPayload)
      }
    )

    // Parse response smartly
    const responseText = await response.text()
    const contentType = response.headers.get('content-type') || ''
    let data: any = null

    // Only parse JSON if we have content and it's JSON
    if (responseText && contentType.includes('application/json')) {
      try {
        data = JSON.parse(responseText)
      } catch (parseError) {
        console.error('❌ Failed to parse JSON:', responseText.substring(0, 200))
        return { 
          success: false, 
          error: `Invalid JSON from Shopify: ${responseText.substring(0, 100)}` 
        }
      }
    }

    // Check for errors
    if (!response.ok) {
      console.error('❌ Shopify fulfillment failed:', {
        status: response.status,
        statusText: response.statusText,
        error: data?.errors || data?.error || responseText
      })

      // Handle specific error cases
      if (response.status === 422 && data?.errors?.base?.includes('already been fulfilled')) {
        console.log('⚠️ Order already fulfilled in Shopify')
        return { success: true } // Not an error for us
      }

      // If 422 or 406, try Fulfillment Orders API (modern Shopify stores require this)
      if (response.status === 422 || response.status === 406) {
        console.log(`⚠️ Classic fulfillment not supported (status ${response.status}), using Fulfillment Orders API...`)
        
        try {
          // Step 1: Get fulfillment orders
          const foResponse = await fetch(
            `https://${SHOPIFY_STORE_DOMAIN}/admin/api/2025-07/orders/${shopifyOrderId}/fulfillment_orders.json`,
            {
              method: 'GET',
              headers: {
                'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN,
                'Content-Type': 'application/json',
                'Accept': 'application/json'
              }
            }
          )
          
          const foText = await foResponse.text()
          const foData = foText ? JSON.parse(foText) : null
          
          if (!foResponse.ok || !foData?.fulfillment_orders?.length) {
            console.error('❌ No fulfillment orders found')
            return { 
              success: false, 
              error: `Shopify API error (${response.status}): ${JSON.stringify(data?.errors || data?.error || response.statusText)}` 
            }
          }
          
          // Step 2: Build fulfillment payload with fulfillment orders
          const fulfillmentOrder = foData.fulfillment_orders[0]
          const lineItemsByFulfillmentOrder = [{
            fulfillment_order_id: fulfillmentOrder.id,
            fulfillment_order_line_items: fulfillmentOrder.line_items.map((li: any) => ({
              id: li.id,
              quantity: li.quantity
            }))
          }]
          
          const foFulfillmentPayload = {
            fulfillment: {
              notify_customer: true,
              tracking_company: 'Digital Delivery',
              tracking_number: `ROAM-${Date.now()}`,
              line_items_by_fulfillment_order: lineItemsByFulfillmentOrder
            }
          }
          
          // Step 3: Create fulfillment via Fulfillment Orders API
          console.log('📦 Creating fulfillment via Fulfillment Orders API...')
          const foFulfillResponse = await fetch(
            `https://${SHOPIFY_STORE_DOMAIN}/admin/api/2025-07/fulfillments.json`,
            {
              method: 'POST',
              headers: {
                'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN,
                'Content-Type': 'application/json',
                'Accept': 'application/json'
              },
              body: JSON.stringify(foFulfillmentPayload)
            }
          )
          
          // Apply same response handling
          const foFulfillText = await foFulfillResponse.text()
          const foContentType = foFulfillResponse.headers.get('content-type') || ''
          let foFulfillData: any = null
          
          if (foFulfillText && foContentType.includes('application/json')) {
            foFulfillData = JSON.parse(foFulfillText)
          }
          
          if (!foFulfillResponse.ok) {
            console.error('❌ Fulfillment Orders API failed:', {
              status: foFulfillResponse.status,
              error: foFulfillData?.errors || foFulfillData?.error
            })
            return { 
              success: false, 
              error: `Fulfillment Orders API error (${foFulfillResponse.status}): ${JSON.stringify(foFulfillData?.errors || foFulfillData?.error || foFulfillResponse.statusText)}` 
            }
          }
          
          // Success via Fulfillment Orders API
          if (foFulfillData?.fulfillment?.id) {
            console.log('✅ Shopify fulfillment created via FO API:', foFulfillData.fulfillment.id)
            return { success: true, fulfillmentId: foFulfillData.fulfillment.id.toString() }
          } else if ([201, 202, 204].includes(foFulfillResponse.status)) {
            console.log(`✅ Shopify fulfillment accepted via FO API (status ${foFulfillResponse.status}, empty body)`)
            return { success: true }
          } else {
            console.warn('⚠️ Unexpected FO API success response:', { status: foFulfillResponse.status })
            return { success: true }
          }
        } catch (foError) {
          console.error('❌ Fulfillment Orders API exception:', foError)
          return { 
            success: false, 
            error: `Fulfillment Orders API failed: ${foError instanceof Error ? foError.message : 'Unknown error'}` 
          }
        }
      }

      return { 
        success: false, 
        error: `Shopify API error (${response.status}): ${JSON.stringify(data?.errors || data?.error || response.statusText)}` 
      }
    }

    // Success: Handle both JSON and empty responses
    if (data?.fulfillment?.id) {
      console.log('✅ Shopify fulfillment created:', data.fulfillment.id)
      return { success: true, fulfillmentId: data.fulfillment.id.toString() }
    } else if ([201, 202, 204].includes(response.status)) {
      console.log(`✅ Shopify fulfillment accepted (status ${response.status}, empty body)`)
      return { success: true }
    } else {
      console.warn('⚠️ Unexpected success response:', { status: response.status, body: responseText.substring(0, 100) })
      return { success: true } // Assume success if status is 2xx
    }

  } catch (error) {
    console.error('❌ Shopify fulfillment exception:', error)
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error' 
    }
  }
}
