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
        notify_customer: false // Don't send Shopify email (we send our own with eSIM codes)
      }
    }

    const response = await fetch(
      `https://${SHOPIFY_STORE_DOMAIN}/admin/api/2025-01/orders/${shopifyOrderId}/fulfillments.json`,
      {
        method: 'POST',
        headers: {
          'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(fulfillmentPayload)
      }
    )

    // Parse response
    const responseText = await response.text()
    let data: any

    try {
      data = JSON.parse(responseText)
    } catch (parseError) {
      console.error('❌ Failed to parse Shopify response:', responseText)
      return { 
        success: false, 
        error: `Invalid response from Shopify: ${responseText.substring(0, 100)}` 
      }
    }

    // Check for errors
    if (!response.ok) {
      console.error('❌ Shopify fulfillment failed:', {
        status: response.status,
        error: data.errors || data.error
      })

      // Handle specific error cases
      if (response.status === 422 && data.errors?.base?.includes('already been fulfilled')) {
        console.log('⚠️ Order already fulfilled in Shopify')
        return { success: true } // Not an error for us
      }

      return { 
        success: false, 
        error: JSON.stringify(data.errors || data.error || 'Unknown error') 
      }
    }

    const fulfillmentId = data.fulfillment?.id
    console.log('✅ Shopify fulfillment created:', fulfillmentId)

    return { 
      success: true, 
      fulfillmentId: fulfillmentId?.toString() 
    }

  } catch (error) {
    console.error('❌ Shopify fulfillment exception:', error)
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error' 
    }
  }
}
