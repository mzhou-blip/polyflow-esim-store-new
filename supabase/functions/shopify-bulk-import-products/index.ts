/**
 * Shopify Bulk Import Products via Bulk Operations API
 * Uses Shopify's bulk mutation API to create products in batches
 * Much faster than sequential API calls (5-7 min for 1200 products)
 */

import { corsHeaders } from '../_shared/cors.ts';

interface RoamProduct {
  code: string;
  name: string;
  price: number;
  retailPrice: number;
  currency: string;
  dataBytes: number;
  duration: {
    amount: number;
    unit: string;
  };
  region: string;
  coverage_areas: string[];
  speed: string | null;
  networkType: string | null;
  activationMethod: string | null;
  locationNetworkList: Array<{
    locationCode: string;
    locationLogo: string;
    locationName: string;
    operatorList: Array<{
      networkType: string;
      operatorName: string;
    }>;
  }>;
}

interface ProductInput {
  title: string;
  sku: string;
  price: string;
  metafields: Array<{
    namespace: string;
    key: string;
    value: string;
    type: string;
  }>;
  tags: string[];
}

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

// Generate JSONL format for bulk operation
function generateBulkJSONL(products: ProductInput[]): string {
  return products
    .map((product) => {
      const productInput = {
        title: product.title,
        vendor: 'Roam eSIM',
        productType: 'eSIM',
        tags: product.tags,
        variants: [
          {
            sku: product.sku,
            price: product.price,
            inventoryPolicy: 'CONTINUE',
          },
        ],
        metafields: product.metafields.map((m) => ({
          namespace: m.namespace,
          key: m.key,
          value: m.value,
          type: m.type,
        })),
      };

      return JSON.stringify({
        input: productInput,
      });
    })
    .join('\n');
}

// Upload JSONL to Shopify staging
async function uploadToStaging(jsonlContent: string): Promise<string> {
  const encoder = new TextEncoder();
  const fileSize = encoder.encode(jsonlContent).length;
  console.log(`📤 Uploading ${fileSize} bytes to Shopify staging...`);

  // Step 1: Request staging URL from Shopify
  const STAGED_UPLOAD_MUTATION = `
    mutation stagedUploadsCreate($input: [StagedUploadInput!]!) {
      stagedUploadsCreate(input: $input) {
        stagedTargets {
          url
          resourceUrl
          parameters {
            name
            value
          }
        }
        userErrors {
          field
          message
        }
      }
    }
  `;

  const stagedUploadResponse = await shopifyGraphQL(STAGED_UPLOAD_MUTATION, {
    input: [
      {
        resource: 'BULK_MUTATION_VARIABLES',
        filename: `roam-products-${Date.now()}.jsonl`,
        mimeType: 'text/jsonl',
        httpMethod: 'POST',
        fileSize: fileSize.toString(),
      },
    ],
  });

  const userErrors = stagedUploadResponse.data.stagedUploadsCreate.userErrors;
  if (userErrors && userErrors.length > 0) {
    throw new Error(`Staged upload errors: ${JSON.stringify(userErrors)}`);
  }

  const stagedTarget = stagedUploadResponse.data.stagedUploadsCreate.stagedTargets[0];

  // Extract the key parameter which contains the file path
  const keyParam = stagedTarget.parameters.find((p: any) => p.name === 'key');
  if (!keyParam) {
    throw new Error('No key parameter in staged upload response');
  }
  
  console.log(`📁 Upload key: ${keyParam.value}`);

  // Step 2: Upload JSONL file to staging URL using FormData
  const formData = new FormData();
  stagedTarget.parameters.forEach((param: any) => {
    formData.append(param.name, param.value);
  });
  formData.append('file', new Blob([jsonlContent], { type: 'text/jsonl' }));

  const uploadResponse = await fetch(stagedTarget.url, {
    method: 'POST',
    body: formData,
  });

  if (!uploadResponse.ok) {
    const errorText = await uploadResponse.text();
    console.error(`❌ Upload failed: ${errorText}`);
    throw new Error(`Failed to upload to staging: ${uploadResponse.status}`);
  }

  // Construct the full staged upload path using the key
  const stagedUploadPath = `${stagedTarget.url}${keyParam.value}`;
  console.log(`✅ Upload complete, stagedUploadPath: ${stagedUploadPath}`);
  
  return stagedUploadPath;
}

// Start bulk operation
async function startBulkOperation(stagedUploadPath: string): Promise<string> {
  console.log(`🚀 Starting bulk operation with staged path: ${stagedUploadPath}`);

  const BULK_OPERATION_MUTATION = `
    mutation bulkOperationRunMutation($mutation: String!, $stagedUploadPath: String!) {
      bulkOperationRunMutation(
        mutation: $mutation
        stagedUploadPath: $stagedUploadPath
      ) {
        bulkOperation {
          id
          status
          url
          createdAt
        }
        userErrors {
          field
          message
        }
      }
    }
  `;

  const response = await shopifyGraphQL(BULK_OPERATION_MUTATION, {
    mutation: 'mutation call($input: ProductInput!) { productCreate(input: $input) { product { id } userErrors { message } } }',
    stagedUploadPath,
  });

  const userErrors = response.data.bulkOperationRunMutation.userErrors;
  if (userErrors && userErrors.length > 0) {
    throw new Error(`Bulk operation errors: ${JSON.stringify(userErrors)}`);
  }

  const bulkOp = response.data.bulkOperationRunMutation.bulkOperation;
  console.log(`✅ Bulk operation started: ${bulkOp.id}`);
  console.log(`   Status: ${bulkOp.status}`);

  return bulkOp.id;
}

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { products } = await req.json() as { products: ProductInput[] };

    if (!products || !Array.isArray(products) || products.length === 0) {
      throw new Error('Invalid products array');
    }

    console.log(`📦 Starting bulk import for ${products.length} products...`);

    // Step 1: Generate JSONL
    console.log('1️⃣ Generating JSONL...');
    const jsonlContent = generateBulkJSONL(products);

    // Step 2: Upload to staging
    console.log('2️⃣ Uploading to Shopify staging...');
    const stagedUploadPath = await uploadToStaging(jsonlContent);

    // Step 3: Start bulk operation
    console.log('3️⃣ Starting bulk operation...');
    const operationId = await startBulkOperation(stagedUploadPath);

    return new Response(
      JSON.stringify({
        success: true,
        operationId,
        productCount: products.length,
        message: 'Bulk import started. Poll for status.',
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (error) {
    console.error('❌❌❌ CRITICAL ERROR ❌❌❌');
    console.error('Function:', 'shopify-bulk-import-products');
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
