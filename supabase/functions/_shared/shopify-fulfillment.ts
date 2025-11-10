import { addESimOrderMetafields } from './add-esim-order-metafields.ts'

interface FulfillmentResult {
  success: boolean
  fulfillmentId?: string
  error?: string
  errorType?: 'digital_items' | 'zero_quantity' | 'canceled' | 'already_fulfilled' | 'api_error' | 'config_error'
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

/**
 * Fulfill a Shopify order using GraphQL API (fulfillmentCreateV2)
 * Recommended by Shopify Support for digital products
 * 
 * @param shopifyOrderId - Shopify's order ID (e.g., "6425387499707")
 * @param orderItems - Array of items (not used in GraphQL approach, fulfills all items)
 * @param orderId - Internal order ID for fetching eSIM data (optional)
 * @param supabaseClient - Supabase client for database access (optional)
 * @returns Fulfillment result with success status and detailed error if failed
 */
export async function fulfillShopifyOrder(
  shopifyOrderId: string,
  orderItems: Array<{ line_item_id: string; quantity: number }>,
  orderId?: string,
  supabaseClient?: any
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

  try {
    // Convert REST order ID to GraphQL ID format
    const graphqlOrderId = `gid://shopify/Order/${shopifyOrderId}`
    console.log('🔍 Step 1: Check existing fulfillments for order', graphqlOrderId)
    
    // Step 1: Check if order already has fulfillments
    const checkQuery = `
      query GetOrder($id: ID!) {
        order(id: $id) {
          id
          displayFulfillmentStatus
          fulfillments(first: 10) {
            id
            status
            createdAt
          }
        }
      }
    `
    
    const checkResult = await shopifyGraphQL(checkQuery, { id: graphqlOrderId })
    const order = checkResult.data?.order
    
    if (!order) {
      return {
        success: false,
        error: `Order ${shopifyOrderId} not found. Verify the order ID is correct.`,
        errorType: 'api_error'
      }
    }
    
    // Check if already fulfilled
    if (order.fulfillments && order.fulfillments.length > 0) {
      const activeFulfillment = order.fulfillments.find(
        (f: any) => f.status === 'SUCCESS' || f.status === 'IN_TRANSIT' || f.status === 'PENDING'
      )
      if (activeFulfillment) {
        console.log('✅ Order already has an active fulfillment')
        return { 
          success: true, 
          fulfillmentId: activeFulfillment.id,
          errorType: 'already_fulfilled'
        }
      }
    }
    
    console.log('🔍 Step 2: Get fulfillment orders')
    
    // Step 2: Get fulfillment orders
    const foQuery = `
      query GetFulfillmentOrders($orderId: ID!) {
        order(id: $orderId) {
          id
          displayFulfillmentStatus
          cancelledAt
          closedAt
          fulfillmentOrders(first: 10) {
            nodes {
              id
              status
              lineItems(first: 50) {
                nodes {
                  id
                  remainingQuantity
                  lineItem {
                    id
                    name
                    requiresShipping
                  }
                }
              }
            }
          }
        }
      }
    `
    
    const foResult = await shopifyGraphQL(foQuery, { orderId: graphqlOrderId })
    const orderData = foResult.data?.order
    
    if (!orderData) {
      return {
        success: false,
        error: 'Unable to retrieve order data',
        errorType: 'api_error'
      }
    }
    
    console.log('📊 Order status:', {
      displayFulfillmentStatus: orderData.displayFulfillmentStatus,
      cancelledAt: orderData.cancelledAt,
      closedAt: orderData.closedAt,
      fulfillmentOrdersCount: orderData.fulfillmentOrders?.nodes?.length
    })
    
    // Check if order is cancelled or closed
    if (orderData.cancelledAt || orderData.closedAt) {
      return {
        success: false,
        error: 'This order is canceled or closed and cannot be fulfilled.',
        errorType: 'canceled'
      }
    }
    
    const fulfillmentOrders = orderData.fulfillmentOrders?.nodes || []
    
    if (fulfillmentOrders.length === 0) {
      return {
        success: false,
        error: 'No fulfillment orders found. This may indicate all items are digital (requires_shipping=false), already fulfilled, or refunded.',
        errorType: 'digital_items'
      }
    }
    
    // Find an open or scheduled fulfillment order
    const openFO = fulfillmentOrders.find(
      (fo: any) => fo.status === 'OPEN' || fo.status === 'SCHEDULED'
    )
    
    if (!openFO) {
      const statuses = fulfillmentOrders.map((fo: any) => fo.status).join(', ')
      console.log('⚠️ No open fulfillment orders. Statuses:', statuses)
      
      return {
        success: false,
        error: `No open fulfillment orders available. Current statuses: ${statuses}. The order may already be fulfilled, closed, or contains only digital items.`,
        errorType: 'zero_quantity'
      }
    }
    
    console.log('✅ Found open fulfillment order:', openFO.id)
    console.log('📦 Line items:', openFO.lineItems.nodes.map((li: any) => ({
      id: li.id,
      name: li.lineItem.name,
      remainingQuantity: li.remainingQuantity,
      requiresShipping: li.lineItem.requiresShipping
    })))
    
    // Step 2.5: Add eSIM metafields for customer email
    if (orderId && supabaseClient) {
      console.log('📱 Step 2.5: Adding eSIM metafields for customer email...')
      const metafieldResult = await addESimOrderMetafields(
        supabaseClient,
        orderId,
        shopifyOrderId
      )
      
      if (!metafieldResult.success) {
        console.warn('⚠️ Could not add eSIM metafields:', metafieldResult.error)
        // Continue anyway - metafields enhance email but aren't critical for fulfillment
      } else {
        console.log('✅ eSIM metafields added successfully')
      }
    }
    
    // Step 3: Create fulfillment using fulfillmentCreateV2
    console.log('🚀 Step 3: Creating fulfillment with notifyCustomer=true')
    
    const fulfillmentMutation = `
      mutation FulfillmentCreateV2($fulfillment: FulfillmentV2Input!) {
        fulfillmentCreateV2(fulfillment: $fulfillment) {
          fulfillment {
            id
            status
            createdAt
          }
          userErrors {
            field
            message
          }
        }
      }
    `
    
    const fulfillmentInput = {
      fulfillment: {
        notifyCustomer: true,
        lineItemsByFulfillmentOrder: [
          {
            fulfillmentOrderId: openFO.id
          }
        ]
      }
    }
    
    const fulfillmentResult = await shopifyGraphQL(fulfillmentMutation, fulfillmentInput)
    const fulfillmentData = fulfillmentResult.data?.fulfillmentCreateV2
    
    // Check for user errors
    if (fulfillmentData?.userErrors && fulfillmentData.userErrors.length > 0) {
      const errors = fulfillmentData.userErrors.map((e: any) => e.message).join(', ')
      console.error('❌ Fulfillment creation failed with user errors:', errors)
      
      return {
        success: false,
        error: `Shopify fulfillment error: ${errors}`,
        errorType: 'api_error'
      }
    }
    
    // Success!
    if (fulfillmentData?.fulfillment?.id) {
      console.log('✅ Fulfillment created successfully:', fulfillmentData.fulfillment.id)
      console.log('📧 Customer notification email sent automatically by Shopify')
      
      return {
        success: true,
        fulfillmentId: fulfillmentData.fulfillment.id
      }
    }
    
    // Unexpected response
    console.warn('⚠️ Unexpected fulfillment response:', fulfillmentData)
    return {
      success: false,
      error: 'Unexpected response from Shopify fulfillment API',
      errorType: 'api_error'
    }

  } catch (error) {
    console.error('❌ Shopify fulfillment exception:', error)
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error',
      errorType: 'api_error'
    }
  }
}
