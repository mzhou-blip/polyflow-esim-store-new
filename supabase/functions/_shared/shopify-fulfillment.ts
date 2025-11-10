interface FulfillmentLineItem {
  id: number  // Shopify line_item_id as integer
  quantity: number
}

interface FulfillmentResult {
  success: boolean
  fulfillmentId?: string
  error?: string
  errorType?: 'digital_items' | 'zero_quantity' | 'canceled' | 'already_fulfilled' | 'api_error' | 'config_error'
}

/**
 * Fulfill a Shopify order using modern FO-first approach with diagnostics
 * 
 * @param shopifyOrderId - Shopify's order ID (e.g., "5678901234")
 * @param orderItems - Array of items with line_item_id and quantity
 * @returns Fulfillment result with success status and detailed error if failed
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
      error: 'Missing Shopify API credentials',
      errorType: 'config_error'
    }
  }

  const baseHeaders = {
    'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN,
    'Content-Type': 'application/json',
    'Accept': 'application/json'
  }

  try {
    console.log('🔍 Step 1: Pre-check existing fulfillments for order', shopifyOrderId)
    
    // Pre-check: Does this order already have fulfillments?
    const existingFulfillmentsResponse = await fetch(
      `https://${SHOPIFY_STORE_DOMAIN}/admin/api/2025-07/orders/${shopifyOrderId}/fulfillments.json`,
      { method: 'GET', headers: baseHeaders }
    )
    
    if (existingFulfillmentsResponse.ok) {
      const existingText = await existingFulfillmentsResponse.text()
      if (existingText) {
        const existingData = JSON.parse(existingText)
        if (existingData.fulfillments?.length > 0) {
          const activeFulfillment = existingData.fulfillments.find(
            (f: any) => f.status === 'success' || f.status === 'in_transit' || f.status === 'pending'
          )
          if (activeFulfillment) {
            console.log('✅ Order already has an active fulfillment, short-circuiting')
            return { 
              success: true, 
              fulfillmentId: activeFulfillment.id?.toString(),
              errorType: 'already_fulfilled'
            }
          }
        }
      }
    }

    console.log('🔍 Step 2: FO-first retrieval (dual probing)')
    
    // Try primary FO endpoint
    let foResponse = await fetch(
      `https://${SHOPIFY_STORE_DOMAIN}/admin/api/2025-07/orders/${shopifyOrderId}/fulfillment_orders.json`,
      { method: 'GET', headers: baseHeaders }
    )
    
    let foData: any = null
    if (foResponse.ok) {
      const foText = await foResponse.text()
      if (foText) foData = JSON.parse(foText)
    }
    
    // If no FO found, try secondary endpoint
    if (!foData?.fulfillment_orders?.length) {
      console.log('⚠️ Primary FO endpoint empty, trying secondary endpoint...')
      foResponse = await fetch(
        `https://${SHOPIFY_STORE_DOMAIN}/admin/api/2025-07/fulfillment_orders.json?order_id=${shopifyOrderId}`,
        { method: 'GET', headers: baseHeaders }
      )
      
      if (foResponse.ok) {
        const foText = await foResponse.text()
        if (foText) foData = JSON.parse(foText)
      }
    }
    
    // If FO found, use modern API
    if (foData?.fulfillment_orders?.length > 0) {
      console.log('✅ Found fulfillment orders, using modern FO API')
      const fulfillmentOrder = foData.fulfillment_orders[0]
      
      const foFulfillmentPayload = {
        fulfillment: {
          notify_customer: true,
          tracking_company: 'Digital Delivery',
          tracking_number: `ROAM-${Date.now()}`,
          line_items_by_fulfillment_order: [{
            fulfillment_order_id: fulfillmentOrder.id,
            fulfillment_order_line_items: fulfillmentOrder.line_items.map((li: any) => ({
              id: li.id,
              quantity: li.quantity
            }))
          }]
        }
      }
      
      const foFulfillResponse = await fetch(
        `https://${SHOPIFY_STORE_DOMAIN}/admin/api/2025-07/fulfillments.json`,
        {
          method: 'POST',
          headers: baseHeaders,
          body: JSON.stringify(foFulfillmentPayload)
        }
      )
      
      const foFulfillText = await foFulfillResponse.text()
      const foContentType = foFulfillResponse.headers.get('content-type') || ''
      let foFulfillData: any = null
      
      if (foFulfillText && foContentType.includes('application/json')) {
        foFulfillData = JSON.parse(foFulfillText)
      }
      
      if (!foFulfillResponse.ok) {
        console.error('❌ FO fulfillment failed:', {
          status: foFulfillResponse.status,
          statusText: foFulfillResponse.statusText,
          contentType: foContentType,
          body: foFulfillText.substring(0, 200)
        })
        return { 
          success: false, 
          error: `Fulfillment Orders API error (${foFulfillResponse.status}): ${foFulfillData?.errors || foFulfillResponse.statusText}`,
          errorType: 'api_error'
        }
      }
      
      // Success
      if (foFulfillData?.fulfillment?.id) {
        console.log('✅ FO fulfillment created:', foFulfillData.fulfillment.id)
        return { success: true, fulfillmentId: foFulfillData.fulfillment.id.toString() }
      } else if ([201, 202, 204].includes(foFulfillResponse.status)) {
        console.log(`✅ FO fulfillment accepted (status ${foFulfillResponse.status})`)
        return { success: true }
      }
    }
    
    console.log('⚠️ No fulfillment orders found, running diagnostics...')
    
    // Step 3: Run diagnostics on the order
    const orderResponse = await fetch(
      `https://${SHOPIFY_STORE_DOMAIN}/admin/api/2025-07/orders/${shopifyOrderId}.json`,
      { method: 'GET', headers: baseHeaders }
    )
    
    if (!orderResponse.ok) {
      console.error('❌ Failed to fetch order for diagnostics:', orderResponse.status)
      return {
        success: false,
        error: `Cannot retrieve order details (${orderResponse.status}). Check if order ID is correct.`,
        errorType: 'api_error'
      }
    }
    
    const orderText = await orderResponse.text()
    const orderData = orderText ? JSON.parse(orderText) : null
    const order = orderData?.order
    
    if (!order) {
      return {
        success: false,
        error: 'Order data not found',
        errorType: 'api_error'
      }
    }
    
    console.log('📊 Order diagnostics:', {
      cancelled_at: order.cancelled_at,
      closed_at: order.closed_at,
      fulfillment_status: order.fulfillment_status,
      line_items_count: order.line_items?.length
    })
    
    // Check if canceled or closed
    if (order.cancelled_at || order.closed_at) {
      return {
        success: false,
        error: 'This order is canceled or closed and cannot be fulfilled in Shopify.',
        errorType: 'canceled'
      }
    }
    
    // Check line items
    const lineItems = order.line_items || []
    const totalFulfillableQty = lineItems.reduce((sum: number, item: any) => sum + (item.fulfillable_quantity || 0), 0)
    const allDigital = lineItems.every((item: any) => item.requires_shipping === false)
    
    console.log('📦 Line items analysis:', {
      total_items: lineItems.length,
      total_fulfillable_qty: totalFulfillableQty,
      all_digital: allDigital,
      requires_shipping: lineItems.map((item: any) => ({ 
        id: item.id, 
        requires_shipping: item.requires_shipping,
        fulfillable_quantity: item.fulfillable_quantity
      }))
    })
    
    if (totalFulfillableQty === 0) {
      return {
        success: false,
        error: 'No fulfillable quantity remains for this order. All items may already be fulfilled, refunded, or adjusted.',
        errorType: 'zero_quantity'
      }
    }
    
    if (allDigital) {
      return {
        success: false,
        error: 'All items in this order are configured as digital (requires_shipping=false). Shopify does not create fulfillment orders for digital products. To enable Shopify fulfillment emails: 1) In Shopify admin, edit each product variant and enable "This is a physical product". 2) Note: This change only affects future orders. For THIS order, the line item properties are locked at purchase time. Consider using an alternative email delivery method for this order.',
        errorType: 'digital_items'
      }
    }
    
    console.log('🔄 Step 4: Attempting classic fulfillment with explicit location_id as last resort...')
    
    // Step 4: Last resort - classic API with location_id
    const locationsResponse = await fetch(
      `https://${SHOPIFY_STORE_DOMAIN}/admin/api/2025-07/locations.json`,
      { method: 'GET', headers: baseHeaders }
    )
    
    if (!locationsResponse.ok) {
      return {
        success: false,
        error: `Cannot retrieve locations (${locationsResponse.status}). Check API permissions.`,
        errorType: 'api_error'
      }
    }
    
    const locationsText = await locationsResponse.text()
    const locationsData = locationsText ? JSON.parse(locationsText) : null
    const activeLocation = locationsData?.locations?.find((loc: any) => loc.active)
    
    if (!activeLocation) {
      return {
        success: false,
        error: 'No active location found in Shopify. Please configure at least one location.',
        errorType: 'config_error'
      }
    }
    
    console.log('📍 Using location:', activeLocation.name, activeLocation.id)
    
    const lineItemsForClassic: FulfillmentLineItem[] = orderItems.map(item => ({
      id: parseInt(item.line_item_id, 10),
      quantity: item.quantity
    }))
    
    const classicPayload = {
      fulfillment: {
        location_id: activeLocation.id,
        line_items: lineItemsForClassic,
        tracking_number: `ROAM-${Date.now()}`,
        tracking_company: 'Digital Delivery',
        notify_customer: true
      }
    }
    
    const classicResponse = await fetch(
      `https://${SHOPIFY_STORE_DOMAIN}/admin/api/2025-07/orders/${shopifyOrderId}/fulfillments.json`,
      {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify(classicPayload)
      }
    )
    
    const classicText = await classicResponse.text()
    const classicContentType = classicResponse.headers.get('content-type') || ''
    let classicData: any = null
    
    if (classicText && classicContentType.includes('application/json')) {
      try {
        classicData = JSON.parse(classicText)
      } catch (e) {
        console.error('Failed to parse classic response:', classicText.substring(0, 200))
      }
    }
    
    if (!classicResponse.ok) {
      console.error('❌ Classic fulfillment with location_id also failed:', {
        status: classicResponse.status,
        statusText: classicResponse.statusText,
        contentType: classicContentType,
        body: classicText.substring(0, 200)
      })
      
      return {
        success: false,
        error: `All fulfillment methods failed. Shopify returned ${classicResponse.status}: ${classicData?.errors || classicResponse.statusText}. The order appears fulfillable but Shopify is rejecting the request. Check Shopify admin for order-specific settings or contact Shopify support.`,
        errorType: 'api_error'
      }
    }
    
    // Success with classic
    if (classicData?.fulfillment?.id) {
      console.log('✅ Classic fulfillment with location_id succeeded:', classicData.fulfillment.id)
      return { success: true, fulfillmentId: classicData.fulfillment.id.toString() }
    } else if ([201, 202, 204].includes(classicResponse.status)) {
      console.log(`✅ Classic fulfillment accepted (status ${classicResponse.status})`)
      return { success: true }
    }
    
    console.warn('⚠️ Unexpected success response from classic API')
    return { success: true }

  } catch (error) {
    console.error('❌ Shopify fulfillment exception:', error)
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error',
      errorType: 'api_error'
    }
  }
}
