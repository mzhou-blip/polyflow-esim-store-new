const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface RequestBody {
  productId: string;
  imageUrl: string;
  altText?: string;
}

Deno.serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { productId, imageUrl, altText } = await req.json() as RequestBody;

    if (!productId || !imageUrl) {
      throw new Error('productId and imageUrl are required');
    }

    // Get Shopify credentials from environment
    const SHOPIFY_ADMIN_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN');
    const SHOPIFY_SHOP_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN');

    if (!SHOPIFY_ADMIN_TOKEN || !SHOPIFY_SHOP_DOMAIN) {
      throw new Error('Missing Shopify credentials');
    }

    const adminUrl = `https://${SHOPIFY_SHOP_DOMAIN}/admin/api/2025-01/graphql.json`;

    // GraphQL mutation to create product media
    const mutation = `
      mutation productCreateMedia($media: [CreateMediaInput!]!, $productId: ID!) {
        productCreateMedia(media: $media, productId: $productId) {
          media {
            id
            alt
            mediaContentType
            preview {
              image {
                url
              }
            }
          }
          mediaUserErrors {
            field
            message
          }
        }
      }
    `;

    const variables = {
      productId: `gid://shopify/Product/${productId.replace('gid://shopify/Product/', '')}`,
      media: [
        {
          originalSource: imageUrl,
          alt: altText || 'Product Image',
          mediaContentType: 'IMAGE'
        }
      ]
    };

    console.log(`📸 Uploading image for product ${productId}: ${imageUrl}`);

    const response = await fetch(adminUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN,
      },
      body: JSON.stringify({ query: mutation, variables }),
    });

    if (!response.ok) {
      throw new Error(`Shopify API error: ${response.status} ${response.statusText}`);
    }

    const result = await response.json();

    if (result.data?.productCreateMedia?.mediaUserErrors?.length > 0) {
      const errors = result.data.productCreateMedia.mediaUserErrors
        .map((e: any) => e.message)
        .join(', ');
      throw new Error(`Shopify errors: ${errors}`);
    }

    console.log(`✓ Successfully uploaded image for ${productId}`);

    return new Response(
      JSON.stringify({
        success: true,
        media: result.data?.productCreateMedia?.media,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('❌ Error uploading product image:', error);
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
