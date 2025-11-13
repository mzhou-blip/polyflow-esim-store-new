/**
 * Check Shopify Bulk Operation Status
 * Polls bulk operation status and returns progress information
 */

import { corsHeaders } from '../_shared/cors.ts';

// Shopify GraphQL helper
async function shopifyGraphQL(query: string, variables: any = {}): Promise<any> {
  const SHOPIFY_STORE_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN');
  const SHOPIFY_ADMIN_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN');
  const SHOPIFY_API_VERSION = '2025-07';

  if (!SHOPIFY_STORE_DOMAIN || !SHOPIFY_ADMIN_TOKEN) {
    throw new Error('Missing Shopify configuration');
  }

  const response = await fetch(
    `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
    {
      method: 'POST',
      headers: {
        'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query, variables }),
    }
  );

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Shopify API error ${response.status}: ${text}`);
  }

  const result = await response.json();

  if (result.errors) {
    throw new Error(`GraphQL errors: ${JSON.stringify(result.errors)}`);
  }

  return result;
}

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { operationId } = await req.json();

    if (!operationId) {
      throw new Error('Missing operationId');
    }

    const BULK_OPERATION_QUERY = `
      query($id: ID!) {
        node(id: $id) {
          ... on BulkOperation {
            id
            status
            errorCode
            createdAt
            completedAt
            objectCount
            fileSize
            url
            partialDataUrl
          }
        }
      }
    `;

    const response = await shopifyGraphQL(BULK_OPERATION_QUERY, { id: operationId });
    const bulkOp = response.data.node;

    if (!bulkOp) {
      throw new Error('Bulk operation not found');
    }

    console.log(`🔍 Operation ${operationId} status: ${bulkOp.status}`);
    console.log(`   Object count: ${bulkOp.objectCount || 0}`);

    // Calculate progress percentage
    let progress = 0;
    if (bulkOp.status === 'COMPLETED') {
      progress = 100;
    } else if (bulkOp.status === 'RUNNING') {
      // Estimate based on time elapsed (rough estimate)
      const elapsed = Date.now() - new Date(bulkOp.createdAt).getTime();
      progress = Math.min(95, Math.floor(elapsed / 1000) * 2); // ~2% per second, cap at 95%
    } else if (bulkOp.status === 'CREATED') {
      progress = 5; // Just started
    }

    return new Response(
      JSON.stringify({
        success: true,
        status: bulkOp.status, // CREATED, RUNNING, COMPLETED, FAILED, CANCELED
        progress,
        objectCount: bulkOp.objectCount,
        errorCode: bulkOp.errorCode,
        resultsUrl: bulkOp.url, // JSONL file with results (only when COMPLETED)
        partialDataUrl: bulkOp.partialDataUrl, // Partial results if failed
        createdAt: bulkOp.createdAt,
        completedAt: bulkOp.completedAt,
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (error) {
    console.error('❌❌❌ CRITICAL ERROR ❌❌❌');
    console.error('Function:', 'shopify-check-bulk-status');
    console.error('Error:', error);
    console.error('Stack:', error instanceof Error ? error.stack : 'N/A');

    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
