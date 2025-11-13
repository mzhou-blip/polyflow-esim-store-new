import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SHOPIFY_API_VERSION = '2025-07';
const SHOPIFY_ADMIN_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN');
const SHOPIFY_STORE_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN');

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

    const response = await fetch(
      `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN!
        },
        body: JSON.stringify({ query: GET_PRODUCTS_QUERY, variables })
      }
    );

    if (!response.ok) {
      throw new Error(`Failed to fetch products: HTTP ${response.status}`);
    }

    const data = await response.json();

    if (data.errors) {
      throw new Error(`GraphQL errors: ${JSON.stringify(data.errors)}`);
    }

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

  const response = await fetch(
    `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN!
      },
      body: JSON.stringify({ query: GET_PUBLICATIONS_QUERY })
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch publications: HTTP ${response.status}`);
  }

  const data = await response.json();

  if (data.errors) {
    throw new Error(`GraphQL errors: ${JSON.stringify(data.errors)}`);
  }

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

async function publishProduct(productId: string, publicationInputs: Array<{ publicationId: string }>): Promise<{ success: boolean; error?: string }> {
  const response = await fetch(
    `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN!
      },
      body: JSON.stringify({
        query: PUBLISH_PRODUCT_MUTATION,
        variables: { id: productId, input: publicationInputs }
      })
    }
  );

  if (!response.ok) {
    return { success: false, error: `HTTP ${response.status}` };
  }

  const data = await response.json();

  if (data.errors) {
    return { success: false, error: JSON.stringify(data.errors) };
  }

  if (data.data.publishablePublish.userErrors.length > 0) {
    const errors = data.data.publishablePublish.userErrors;
    return { success: false, error: errors.map((e: { field: string; message: string }) => `${e.field}: ${e.message}`).join(', ') };
  }

  return { success: true };
}

async function verifyPublish(productId: string): Promise<Array<{ name: string; isPublished: boolean }>> {
  const response = await fetch(
    `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN!
      },
      body: JSON.stringify({
        query: VERIFY_PUBLISH_QUERY,
        variables: { id: productId }
      })
    }
  );

  if (!response.ok) {
    console.warn(`  ⚠️ Verification failed: HTTP ${response.status}`);
    return [];
  }

  const data = await response.json();

  if (data.errors || !data.data.product) {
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

    // Step 3: Publish products in batches
    console.log(`\n📤 Publishing ${products.length} products to ${names.length} publication(s)...`);
    
    const BATCH_SIZE = 50;
    let publishedCount = 0;
    let failedCount = 0;
    const failures: Array<{ title: string; error: string }> = [];

    for (let i = 0; i < products.length; i += BATCH_SIZE) {
      const batch = products.slice(i, i + BATCH_SIZE);
      console.log(`\n📦 Processing batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(products.length / BATCH_SIZE)} (${batch.length} products)...`);

      const batchPromises = batch.map(async (product) => {
        try {
          // Publish product
          const publishResult = await publishProduct(product.id, publicationInputs);

          if (!publishResult.success) {
            console.error(`  ❌ ${product.title}: ${publishResult.error}`);
            failedCount++;
            failures.push({ title: product.title, error: publishResult.error || 'Unknown error' });
            return;
          }

          // Verify publication status
          const verificationResults = await verifyPublish(product.id);
          const publishedTo = verificationResults.filter(v => v.isPublished).map(v => v.name);

          if (publishedTo.length > 0) {
            console.log(`  ✅ ${product.title} → ${publishedTo.join(', ')}`);
            publishedCount++;
          } else {
            console.warn(`  ⚠️ ${product.title}: Published but verification shows no publications`);
            failedCount++;
            failures.push({ title: product.title, error: 'Verification failed' });
          }
        } catch (error) {
          console.error(`  ❌ ${product.title}:`, error);
          failedCount++;
          failures.push({ title: product.title, error: error instanceof Error ? error.message : 'Unknown error' });
        }
      });

      await Promise.allSettled(batchPromises);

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
