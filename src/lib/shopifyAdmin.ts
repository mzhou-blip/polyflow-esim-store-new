import { getProducts } from './productDataUtils';
import type { Product } from '@/types/product';

const SHOPIFY_API_VERSION = '2025-07';
const SHOPIFY_STORE_PERMANENT_DOMAIN = 'roam-esim.myshopify.com';
const SHOPIFY_ADMIN_URL = `https://${SHOPIFY_STORE_PERMANENT_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`;

// Admin API requires the token to be fetched from environment
let ADMIN_TOKEN: string | null = null;

export function setAdminToken(token: string) {
  ADMIN_TOKEN = token;
}

async function adminApiRequest(query: string, variables: any = {}) {
  if (!ADMIN_TOKEN) {
    throw new Error('Admin token not set. Call setAdminToken() first.');
  }

  const VITE_SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
  const edgeFunctionUrl = `${VITE_SUPABASE_URL}/functions/v1/shopify-admin-upload`;

  // Get the current user's session token for authentication
  const { supabase } = await import('@/integrations/supabase/client');
  const { data: { session } } = await supabase.auth.getSession();
  
  if (!session) {
    throw new Error('User not authenticated');
  }

  const response = await fetch(edgeFunctionUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({
      adminToken: ADMIN_TOKEN,
      query,
      variables,
    }),
  });

  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`);
  }

  const data = await response.json();
  
  if (data.errors) {
    throw new Error(`Shopify Admin API error: ${data.errors.map((e: any) => e.message).join(', ')}`);
  }

  return data;
}

const CREATE_PRODUCT_MUTATION = `
  mutation createProduct($input: ProductInput!) {
    productCreate(input: $input) {
      product {
        id
        title
        handle
        status
        variants(first: 1) {
          edges {
            node {
              id
              sku
              price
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
`;

const UPDATE_PRODUCT_METAFIELDS_MUTATION = `
  mutation updateProductMetafields($input: ProductInput!) {
    productUpdate(input: $input) {
      product {
        id
        title
      }
      userErrors {
        field
        message
      }
    }
  }
`;

export interface ProductUploadResult {
  success: boolean;
  productId?: string;
  title: string;
  error?: string;
}

function convertBytesToString(bytes: number): string {
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) {
    return `${gb.toFixed(0)}GB`;
  }
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(0)}MB`;
}

export async function uploadProductToShopify(product: Product): Promise<ProductUploadResult> {
  try {
    const dataSize = convertBytesToString(product.dataBytes);
    const duration = `${product.duration.amount}${product.duration.unit === 'DAY' ? 'D' : product.duration.unit}`;
    
    // Format network coverage for display
    const networkCoverage = product.locationNetworkList.map(loc => ({
      country: loc.locationName,
      code: loc.locationCode,
      operators: loc.operatorList.map(op => op.operatorName)
    }));

    // Create product with metafields
    const productInput = {
      title: product.name,
      descriptionHtml: `<p>${dataSize} data plan valid for ${product.duration.amount} day${product.duration.amount > 1 ? 's' : ''}</p><p>Region: ${product.region}</p><p>Network Coverage: ${product.locationNetworkList.map(l => l.locationName).join(', ')}</p>`,
      productType: 'eSIM Data Plan',
      vendor: 'Roam',
      status: 'ACTIVE',
      variants: [
        {
          price: (product.price / 100).toFixed(2),
          sku: product.code,
          inventoryPolicy: 'CONTINUE',
          inventoryManagement: null,
        }
      ],
      metafields: [
        {
          namespace: 'roam',
          key: 'product_code',
          value: product.code,
          type: 'single_line_text_field'
        },
        {
          namespace: 'roam',
          key: 'region_codes',
          value: product.region,
          type: 'single_line_text_field'
        },
        {
          namespace: 'roam',
          key: 'data_bytes',
          value: product.dataBytes.toString(),
          type: 'number_integer'
        },
        {
          namespace: 'roam',
          key: 'data_display',
          value: dataSize,
          type: 'single_line_text_field'
        },
        {
          namespace: 'roam',
          key: 'duration_amount',
          value: product.duration.amount.toString(),
          type: 'number_integer'
        },
        {
          namespace: 'roam',
          key: 'duration_unit',
          value: product.duration.unit,
          type: 'single_line_text_field'
        },
        {
          namespace: 'roam',
          key: 'duration_display',
          value: duration,
          type: 'single_line_text_field'
        },
        {
          namespace: 'roam',
          key: 'network_coverage',
          value: JSON.stringify(networkCoverage),
          type: 'json'
        },
        {
          namespace: 'roam',
          key: 'network_type',
          value: product.networkType || '4G/5G',
          type: 'single_line_text_field'
        },
        {
          namespace: 'roam',
          key: 'activation_method',
          value: product.activationMethod || 'Automatic',
          type: 'single_line_text_field'
        }
      ]
    };

    const result = await adminApiRequest(CREATE_PRODUCT_MUTATION, {
      input: productInput
    });

    if (result.data.productCreate.userErrors.length > 0) {
      const errors = result.data.productCreate.userErrors.map((e: any) => e.message).join(', ');
      return {
        success: false,
        title: product.name,
        error: errors
      };
    }

    return {
      success: true,
      productId: result.data.productCreate.product.id,
      title: product.name
    };

  } catch (error) {
    return {
      success: false,
      title: product.name,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

export async function batchUploadProducts(onProgress?: (current: number, total: number) => void): Promise<ProductUploadResult[]> {
  const products = getProducts();
  const results: ProductUploadResult[] = [];

  for (let i = 0; i < products.length; i++) {
    const result = await uploadProductToShopify(products[i]);
    results.push(result);
    
    if (onProgress) {
      onProgress(i + 1, products.length);
    }

    // Rate limiting: wait 500ms between requests
    if (i < products.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }

  return results;
}
