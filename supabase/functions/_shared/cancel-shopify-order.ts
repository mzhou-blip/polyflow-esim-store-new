/**
 * Cancel a Shopify order with automatic refund and customer notification
 * Uses Shopify Admin API orderCancel mutation
 */

const SHOPIFY_ADMIN_ACCESS_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN');
const SHOPIFY_STORE_PERMANENT_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN');
const SHOPIFY_API_VERSION = '2025-07';

interface CancellationResult {
  success: boolean;
  order?: {
    id: string;
    cancelledAt: string;
    cancelReason: string;
  };
  refund?: {
    id: string;
    createdAt: string;
    amount: string;
    currencyCode: string;
  };
  error?: string;
}

export async function cancelShopifyOrder(
  shopifyOrderId: string,
  reason: 'CUSTOMER' | 'INVENTORY' | 'FRAUD' | 'DECLINED' | 'OTHER' = 'INVENTORY',
  notifyCustomer: boolean = true,
  refund: boolean = true
): Promise<CancellationResult> {
  try {
    console.log(`🔴 Cancelling Shopify order: ${shopifyOrderId}`);
    console.log(`   Reason: ${reason}, Notify: ${notifyCustomer}, Refund: ${refund}`);

    // Convert numeric ID to GraphQL ID format if needed
    const graphqlOrderId = shopifyOrderId.startsWith('gid://')
      ? shopifyOrderId
      : `gid://shopify/Order/${shopifyOrderId}`;

    const mutation = `
      mutation orderCancel($orderId: ID!, $reason: OrderCancelReason!, $notifyCustomer: Boolean!, $refund: Boolean!) {
        orderCancel(orderId: $orderId, reason: $reason, notifyCustomer: $notifyCustomer, refund: $refund) {
          orderCancelUserErrors {
            field
            message
          }
          order {
            id
            cancelledAt
            cancelReason
            refunds(first: 1) {
              id
              createdAt
              totalRefundedSet {
                shopMoney {
                  amount
                  currencyCode
                }
              }
            }
          }
        }
      }
    `;

    const response = await fetch(
      `https://${SHOPIFY_STORE_PERMANENT_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': SHOPIFY_ADMIN_ACCESS_TOKEN!,
        },
        body: JSON.stringify({
          query: mutation,
          variables: {
            orderId: graphqlOrderId,
            reason,
            notifyCustomer,
            refund,
          },
        }),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Shopify API error:', response.status, errorText);
      return {
        success: false,
        error: `Shopify API error: ${response.status}`,
      };
    }

    const data = await response.json();

    // Check for GraphQL errors
    if (data.errors) {
      console.error('❌ GraphQL errors:', data.errors);
      return {
        success: false,
        error: data.errors.map((e: any) => e.message).join(', '),
      };
    }

    // Check for user errors
    if (data.data.orderCancel.orderCancelUserErrors?.length > 0) {
      const errors = data.data.orderCancel.orderCancelUserErrors;
      console.error('❌ Order cancel errors:', errors);
      return {
        success: false,
        error: errors.map((e: any) => e.message).join(', '),
      };
    }

    const order = data.data.orderCancel.order;
    if (!order) {
      console.error('❌ No order data returned');
      return {
        success: false,
        error: 'Order cancellation failed - no order data returned',
      };
    }

    console.log('✅ Order cancelled successfully:', order.id);
    console.log('   Cancelled at:', order.cancelledAt);
    console.log('   Reason:', order.cancelReason);

    // Extract refund information if available
    let refundInfo;
    if (order.refunds && order.refunds.length > 0) {
      const latestRefund = order.refunds[0];
      refundInfo = {
        id: latestRefund.id,
        createdAt: latestRefund.createdAt,
        amount: latestRefund.totalRefundedSet.shopMoney.amount,
        currencyCode: latestRefund.totalRefundedSet.shopMoney.currencyCode,
      };
      console.log('✅ Refund processed:', refundInfo.id);
      console.log('   Amount:', refundInfo.amount, refundInfo.currencyCode);
    }

    return {
      success: true,
      order: {
        id: order.id,
        cancelledAt: order.cancelledAt,
        cancelReason: order.cancelReason,
      },
      refund: refundInfo,
    };
  } catch (error) {
    console.error('❌ Exception cancelling order:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
