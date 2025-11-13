import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SHOPIFY_API_VERSION = '2025-07';
const SHOPIFY_ADMIN_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN');
const SHOPIFY_STORE_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN');

interface RateLimitInfo {
  currentCost: number;
  availablePoints: number;
  restoreRate: number;
  maxPoints: number;
}

function extractRateLimitInfo(response: Response, data: any): RateLimitInfo | null {
  // Check HTTP 429 status
  if (response.status === 429) {
    return { currentCost: 0, availablePoints: 0, restoreRate: 0, maxPoints: 0 };
  }
  
  // Check GraphQL extensions for throttle status
  if (data?.extensions?.cost?.throttleStatus) {
    const throttle = data.extensions.cost.throttleStatus;
    return {
      currentCost: throttle.currentlyAvailable || 0,
      availablePoints: throttle.currentlyAvailable || 0,
      restoreRate: throttle.restoreRate || 0,
      maxPoints: throttle.maximumAvailable || 0
    };
  }
  
  return null;
}

async function handleRateLimit(attemptNumber: number): Promise<void> {
  const baseDelay = 2000; // 2 seconds base
  const maxDelay = 60000; // 60 seconds max
  const delay = Math.min(baseDelay * Math.pow(2, attemptNumber), maxDelay);
  
  console.log(`⏳ Rate limit hit. Waiting ${delay}ms before retry (attempt ${attemptNumber + 1})...`);
  await new Promise(resolve => setTimeout(resolve, delay));
}

async function makeShopifyRequest(
  query: string, 
  variables: any,
  operation: string
): Promise<{ success: boolean; data?: any; error?: string; rateLimited?: boolean }> {
  
  const MAX_RETRIES = 3;
  
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const response = await fetch(
      `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN!
        },
        body: JSON.stringify({ query, variables })
      }
    );
    
    // Check for rate limit (429)
    if (response.status === 429) {
      if (attempt < MAX_RETRIES - 1) {
        await handleRateLimit(attempt);
        continue; // Retry
      } else {
        return {
          success: false,
          error: 'Rate limit exceeded after 3 retries',
          rateLimited: true
        };
      }
    }
    
    if (!response.ok) {
      return {
        success: false,
        error: `HTTP error! status: ${response.status}`
      };
    }
    
    const data = await response.json();
    
    // Check GraphQL throttle status
    const rateLimitInfo = extractRateLimitInfo(response, data);
    if (rateLimitInfo) {
      console.log(`🔍 API Call: ${operation}`);
      console.log(`   Available: ${rateLimitInfo.availablePoints}/${rateLimitInfo.maxPoints} points`);
      console.log(`   Restore rate: ${rateLimitInfo.restoreRate} pts/sec`);
      
      if (rateLimitInfo.availablePoints < 100) {
        console.log(`⚠️ Low points remaining: ${rateLimitInfo.availablePoints}/${rateLimitInfo.maxPoints}`);
        console.log(`⏳ Proactive throttle: Waiting 2 seconds...`);
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
    }
    
    if (data.errors) {
      return {
        success: false,
        error: `GraphQL errors: ${JSON.stringify(data.errors)}`
      };
    }
    
    return { success: true, data };
  }
  
  return {
    success: false,
    error: 'Max retries exceeded'
  };
}

// GraphQL query to get all products
const GET_PRODUCTS_QUERY = `
  query GetProducts($first: Int!, $after: String) {
    products(first: $first, after: $after) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          id
          title
          handle
        }
      }
    }
  }
`;

// GraphQL query to get publications
const GET_PUBLICATIONS_QUERY = `
  query GetPublications {
    publications(first: 20) {
      edges {
        node {
          id
          name
        }
      }
    }
  }
`;

// GraphQL mutation to publish product
const PUBLISH_PRODUCT_MUTATION = `
  mutation PublishProduct($id: ID!, $input: [PublicationInput!]!) {
    publishablePublish(id: $id, input: $input) {
      publishable {
        availablePublicationsCount {
          count
        }
      }
      userErrors {
        field
        message
      }
    }
  }
`;

// GraphQL query to verify publication status
const VERIFY_PUBLISH_QUERY = `
  query VerifyPublish($id: ID!) {
    product(id: $id) {
      id
      title
      resourcePublications(first: 20) {
        edges {
          node {
            isPublished
            publication {
              id
              name
            }
          }
        }
      }
    }
  }
`;

interface Publication {
  id: string;
  name: string;
}

interface Product {
  id: string;
  title: string;
  handle: string;
}

async function fetchAllProducts(): Promise<Product[]> {
  const products: Product[] = [];
  let hasNextPage = true;
  let cursor: string | null = null;

  console.log('📦 Fetching all products from Shopify...');

  while (hasNextPage) {
    const variables: { first: number; after?: string } = { first: 250 };
    if (cursor) {
      variables.after = cursor;
    }

    const result = await makeShopifyRequest(GET_PRODUCTS_QUERY, variables, 'Fetch Products');
    
    if (!result.success) {
      throw new Error(`Failed to fetch products: ${result.error}`);
    }

    const data = result.data;
    const edges = data.data.products.edges;
    products.push(...edges.map((edge: { node: Product }) => edge.node));

    hasNextPage = data.data.products.pageInfo.hasNextPage;
    cursor = data.data.products.pageInfo.endCursor;

    console.log(`  Fetched ${products.length} products so far...`);
  }

  console.log(`✅ Total products fetched: ${products.length}`);
  return products;
}

async function getTargetPublications(): Promise<{ publications: Publication[]; names: string[] }> {
  console.log('🔍 Looking up target publications...');

  const result = await makeShopifyRequest(GET_PUBLICATIONS_QUERY, {}, 'Get Publications');
  
  if (!result.success) {
    throw new Error(`Failed to fetch publications: ${result.error}`);
  }

  const data = result.data;
  const allPublications: Publication[] = data.data.publications.edges.map((edge: { node: Publication }) => edge.node);
  
  console.log(`  Found ${allPublications.length} total publications:`);
  allPublications.forEach(pub => console.log(`    - ${pub.name} (${pub.id})`));

  // Filter for relevant publications
  const targetKeywords = ['online store', 'storefront', 'custom storefront', 'hydrogen', 'headless'];
  const filtered = allPublications.filter(pub => 
    targetKeywords.some(keyword => pub.name.toLowerCase().includes(keyword))
  );

  // If no matches, use all publications as fallback
  const targetPublications = filtered.length > 0 ? filtered : allPublications;
  const names = targetPublications.map(p => p.name);

  console.log(`✅ Target publications (${targetPublications.length}): ${names.join(', ')}`);

  return { publications: targetPublications, names };
}

async function publishProduct(productId: string, publicationInputs: Array<{ publicationId: string }>): Promise<{ success: boolean; error?: string; rateLimited?: boolean }> {
  const result = await makeShopifyRequest(
    PUBLISH_PRODUCT_MUTATION,
    { id: productId, input: publicationInputs },
    `Publish Product: ${productId}`
  );

  if (!result.success) {
    return { success: false, error: result.error, rateLimited: result.rateLimited };
  }

  const data = result.data;

  if (data.data.publishablePublish.userErrors.length > 0) {
    const errors = data.data.publishablePublish.userErrors;
    return { success: false, error: errors.map((e: { field: string; message: string }) => `${e.field}: ${e.message}`).join(', ') };
  }

  return { success: true };
}

async function verifyPublish(productId: string): Promise<Array<{ name: string; isPublished: boolean }>> {
  const result = await makeShopifyRequest(
    VERIFY_PUBLISH_QUERY,
    { id: productId },
    'Verify Publish'
  );

  if (!result.success) {
    console.warn(`  ⚠️ Verification failed: ${result.error}`);
    return [];
  }

  const data = result.data;

  if (!data.data.product) {
    return [];
  }

  return data.data.product.resourcePublications.edges.map((edge: { node: { publication: { name: string }; isPublished: boolean } }) => ({
    name: edge.node.publication.name,
    isPublished: edge.node.isPublished
  }));
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    console.log('📢 Starting bulk product publishing...');

    // Step 1: Get target publications
    const { publications, names } = await getTargetPublications();
    const publicationInputs = publications.map(pub => ({ publicationId: pub.id }));

    // Step 2: Fetch all products
    const products = await fetchAllProducts();

    if (products.length === 0) {
      return new Response(JSON.stringify({
        success: true,
        total: 0,
        published: 0,
        failed: 0,
        publicationNames: names
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Step 3: Publish products sequentially with small batches
    console.log(`\n📤 Publishing ${products.length} products to ${names.length} publication(s)...`);
    console.log('⚡ Processing: 5 products at a time with 1 second delay between batches (safe rate limiting)');
    
    const BATCH_SIZE = 5; // Reduced from 50 to 5
    let publishedCount = 0;
    let failedCount = 0;
    const failures: Array<{ title: string; error: string }> = [];
    let processed = 0;

    for (let i = 0; i < products.length; i += BATCH_SIZE) {
      const batch = products.slice(i, i + BATCH_SIZE);
      console.log(`\n📦 Batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(products.length / BATCH_SIZE)} (${batch.length} products)...`);
      console.log(`   Progress: ${processed}/${products.length} products`);

      // Process batch sequentially (fail-fast)
      for (const product of batch) {
        try {
          console.log(`  📤 Publishing: ${product.title}`);
          
          // Publish product
          const publishResult = await publishProduct(product.id, publicationInputs);

          if (!publishResult.success) {
            const errorMsg = `Failed to publish "${product.title}": ${publishResult.error}`;
            console.error(`  ❌ ${errorMsg}`);
            
            // FAIL-FAST: Stop immediately on error
            throw new Error(errorMsg);
          }

          // Verify publication status
          const verificationResults = await verifyPublish(product.id);
          const publishedTo = verificationResults.filter(v => v.isPublished).map(v => v.name);

          if (publishedTo.length > 0) {
            console.log(`  ✅ ${product.title} → ${publishedTo.join(', ')}`);
            publishedCount++;
          } else {
            const errorMsg = `Published "${product.title}" but verification shows no publications`;
            console.error(`  ❌ ${errorMsg}`);
            
            // FAIL-FAST: Stop immediately on verification failure
            throw new Error(errorMsg);
          }
          
          processed++;
        } catch (error) {
          // Log the error and stop processing
          console.error(`\n🛑 Publishing stopped at product ${processed + 1}/${products.length}`);
          console.error(`   Successfully published: ${publishedCount} products`);
          console.error(`   Error: ${error instanceof Error ? error.message : 'Unknown error'}`);
          
          // Return partial results with error
          return new Response(
            JSON.stringify({
              success: false,
              error: error instanceof Error ? error.message : 'Unknown error',
              processed: processed,
              total: products.length,
              published: publishedCount,
              failed: products.length - publishedCount,
              publicationNames: names,
              message: `Publishing stopped after processing ${processed}/${products.length} products due to error`
            }),
            {
              status: 500,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            }
          );
        }
      }

      // Rate limiting between batches
      if (i + BATCH_SIZE < products.length) {
        console.log('  ⏳ Waiting 1 second before next batch...');
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }

    console.log(`\n✅ Publishing complete!`);
    console.log(`   Total: ${products.length}`);
    console.log(`   Published: ${publishedCount}`);
    console.log(`   Failed: ${failedCount}`);

    if (failures.length > 0) {
      console.log('\n❌ Failures:');
      failures.forEach(f => console.log(`   - ${f.title}: ${f.error}`));
    }

    return new Response(JSON.stringify({
      success: true,
      total: products.length,
      published: publishedCount,
      failed: failedCount,
      publicationNames: names,
      failures: failures.length > 0 ? failures : undefined
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('❌ Bulk publishing error:', error);
    return new Response(JSON.stringify({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
