const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface RequestBody {
  title: string
  sku: string
  price: string
  metafields: Array<{
    namespace: string
    key: string
    value: string
    type: string
  }>
  tags: string[]
}

Deno.serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    const { title, sku, price, metafields, tags }: RequestBody = await req.json()

    console.log(`📦 Creating product: ${title} (SKU: ${sku}, Price: $${price})`)

    const shopifyDomain = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN')
    const accessToken = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN')

    if (!shopifyDomain || !accessToken) {
      throw new Error('Shopify credentials not configured')
    }

    const shopifyApiUrl = `https://${shopifyDomain}/admin/api/2025-07/graphql.json`

    // Convert metafields to GraphQL format
    const metafieldsInput = metafields.map(m => ({
      namespace: m.namespace,
      key: m.key,
      value: m.value,
      type: m.type
    }))

    // GraphQL mutation to create product
    const mutation = `
      mutation createProductWithMetafields($input: ProductInput!) {
        productCreate(input: $input) {
          product {
            id
            title
            handle
            variants(first: 1) {
              edges {
                node {
                  id
                  sku
                  price
                }
              }
            }
            metafields(first: 20) {
              edges {
                node {
                  namespace
                  key
                  value
                }
              }
            }
          }
          userErrors {
            field
            message
          }
        }
      }
    `

    const variables = {
      input: {
        title,
        vendor: 'Roam eSIM',
        productType: 'eSIM',
        tags,
        variants: [
          {
            sku,
            price,
            inventoryPolicy: 'CONTINUE'
          }
        ],
        metafields: metafieldsInput
      }
    }

    console.log('📤 Sending GraphQL mutation to Shopify...')

    const response = await fetch(shopifyApiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': accessToken
      },
      body: JSON.stringify({ query: mutation, variables })
    })

    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(`Shopify API error ${response.status}: ${errorText}`)
    }

    const data = await response.json()

    if (data.errors) {
      throw new Error(`GraphQL errors: ${JSON.stringify(data.errors)}`)
    }

    const { productCreate } = data.data

    if (productCreate.userErrors && productCreate.userErrors.length > 0) {
      throw new Error(`Product creation errors: ${JSON.stringify(productCreate.userErrors)}`)
    }

    const createdProduct = productCreate.product
    const productId = createdProduct.id.replace('gid://shopify/Product/', '')

    console.log(`✅ Product created successfully! ID: ${productId}`)

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          productId,
          title: createdProduct.title,
          handle: createdProduct.handle,
          metafieldCount: createdProduct.metafields.edges.length
        }
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    )

  } catch (error) {
    console.error('❌ Error creating product:', error)
    
    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500
      }
    )
  }
})
