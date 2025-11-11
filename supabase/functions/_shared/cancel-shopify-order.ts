/**
 * Cancel a Shopify order with automatic refund and customer notification
 * Uses Shopify Admin API orderCancel mutation
 */

const SHOPIFY_ADMIN_ACCESS_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN');
const SHOPIFY_STORE_PERMANENT_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN');
const SHOPIFY_API_VERSION = '2025-07';

interface CancellationResult {
  success: boolean;
  jobId?: string;      // Job ID for tracking async cancellation
  jobDone?: boolean;   // Whether cancellation completed immediately
  error?: string;
}

export async function cancelShopifyOrder(
  shopifyOrderId: string,
  reason: 'CUSTOMER' | 'INVENTORY' | 'FRAUD' | 'DECLINED' | 'OTHER' = 'INVENTORY',
  notifyCustomer: boolean = true,
  refund: boolean = true,
  restock: boolean = true
): Promise<CancellationResult> {
  try {
    console.log(`🔴 Cancelling Shopify order: ${shopifyOrderId}`);
    console.log(`   Reason: ${reason}, Notify: ${notifyCustomer}, Refund: ${refund}`);

    // Convert numeric ID to GraphQL ID format if needed
    const graphqlOrderId = shopifyOrderId.startsWith('gid://')
      ? shopifyOrderId
      : `gid://shopify/Order/${shopifyOrderId}`;

    const mutation = `
      mutation orderCancel($orderId: ID!, $reason: OrderCancelReason!, $notifyCustomer: Boolean!, $refund: Boolean!, $restock: Boolean!) {
        orderCancel(orderId: $orderId, reason: $reason, notifyCustomer: $notifyCustomer, refund: $refund, restock: $restock) {
          orderCancelUserErrors {
            field
            message
            code
          }
          job {
            id
            done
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
            restock,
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
        error: errors.map((e: any) => `${e.message} (${e.code})`).join(', '),
      };
    }

    const job = data.data.orderCancel.job;
    if (!job) {
      console.error('❌ No job data returned');
      return {
        success: false,
        error: 'Order cancellation failed - no job data returned',
      };
    }

    console.log('✅ Order cancellation job created:', job.id);
    console.log('   Job completed immediately:', job.done);
    console.log('   Reason:', reason);
    console.log('   Notify customer:', notifyCustomer);
    console.log('   Refund:', refund);
    console.log('   Restock:', restock);

    return {
      success: true,
      jobId: job.id,
      jobDone: job.done,
    };
  } catch (error) {
    console.error('❌ Exception cancelling order:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
