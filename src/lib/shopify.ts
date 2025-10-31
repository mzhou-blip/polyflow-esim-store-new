import { toast } from "sonner";

// Shopify configuration
export const SHOPIFY_API_VERSION = '2025-07';
export const SHOPIFY_STORE_PERMANENT_DOMAIN = 'store-quest-build-4vlqi.myshopify.com';
export const SHOPIFY_STOREFRONT_URL = `https://${SHOPIFY_STORE_PERMANENT_DOMAIN}/api/${SHOPIFY_API_VERSION}/graphql.json`;
export const SHOPIFY_STOREFRONT_TOKEN = 'ed5feb2c888f7e1586e85ea0dda64255';

// TypeScript types
export interface ShopifyProduct {
  node: {
    id: string;
    title: string;
    description: string;
    handle: string;
    priceRange: {
      minVariantPrice: {
        amount: string;
        currencyCode: string;
      };
    };
    images: {
      edges: Array<{
        node: {
          url: string;
          altText: string | null;
        };
      }>;
    };
    variants: {
      edges: Array<{
        node: {
          id: string;
          title: string;
          sku: string;
          price: {
            amount: string;
            currencyCode: string;
          };
          availableForSale: boolean;
          selectedOptions: Array<{
            name: string;
            value: string;
          }>;
        };
      }>;
    };
    options: Array<{
      name: string;
      values: string[];
    }>;
    roamCode?: {
      value: string;
    };
    regionCodes?: {
      value: string;
    };
    dataBytes?: {
      value: string;
    };
    dataDisplay?: {
      value: string;
    };
    durationAmount?: {
      value: string;
    };
    durationUnit?: {
      value: string;
    };
    durationDisplay?: {
      value: string;
    };
    networkCoverage?: {
      value: string;
    };
    networkType?: {
      value: string;
    };
    activationMethod?: {
      value: string;
    };
    speed?: {
      value: string;
    };
    locationFlags?: {
      value: string;
    };
  };
}

// Storefront API helper function
export async function storefrontApiRequest(query: string, variables: any = {}) {
  const response = await fetch(SHOPIFY_STOREFRONT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Storefront-Access-Token': SHOPIFY_STOREFRONT_TOKEN
    },
    body: JSON.stringify({
      query,
      variables,
    }),
  });

  if (response.status === 402) {
    toast.error("Shopify: Payment required", {
      description: "Shopify API access requires an active Shopify billing plan. Your store needs to be upgraded to a paid plan. Visit https://admin.shopify.com to upgrade.",
    });
    return;
  }

  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`);
  }

  const data = await response.json();
  
  if (data.errors) {
    throw new Error(`Error calling Shopify: ${data.errors.map((e: any) => e.message).join(', ')}`);
  }

  return data;
}

// Fetch products query
export const PRODUCTS_QUERY = `
  query GetProducts($first: Int!) {
    products(first: $first) {
      edges {
        node {
          id
          title
          description
          handle
          priceRange {
            minVariantPrice {
              amount
              currencyCode
            }
          }
          images(first: 5) {
            edges {
              node {
                url
                altText
              }
            }
          }
          variants(first: 10) {
            edges {
              node {
                id
                title
                sku
                price {
                  amount
                  currencyCode
                }
                availableForSale
                selectedOptions {
                  name
                  value
                }
              }
            }
          }
          options {
            name
            values
          }
          roamCode: metafield(namespace: "roam", key: "product_code") {
            value
          }
          regionCodes: metafield(namespace: "roam", key: "region_codes") {
            value
          }
          dataBytes: metafield(namespace: "roam", key: "data_bytes") {
            value
          }
          dataDisplay: metafield(namespace: "roam", key: "data_display") {
            value
          }
          durationAmount: metafield(namespace: "roam", key: "duration_amount") {
            value
          }
          durationUnit: metafield(namespace: "roam", key: "duration_unit") {
            value
          }
          durationDisplay: metafield(namespace: "roam", key: "duration_display") {
            value
          }
          networkCoverage: metafield(namespace: "roam", key: "network_coverage") {
            value
          }
          networkType: metafield(namespace: "roam", key: "network_type") {
            value
          }
          activationMethod: metafield(namespace: "roam", key: "activation_method") {
            value
          }
          speed: metafield(namespace: "roam", key: "speed") {
            value
          }
          locationFlags: metafield(namespace: "roam", key: "location_flags") {
            value
          }
        }
      }
    }
  }
`;

// Fetch single product by handle
export const PRODUCT_BY_HANDLE_QUERY = `
  query GetProductByHandle($handle: String!) {
    productByHandle(handle: $handle) {
      id
      title
      description
      handle
      priceRange {
        minVariantPrice {
          amount
          currencyCode
        }
      }
      images(first: 5) {
        edges {
          node {
            url
            altText
          }
        }
      }
      variants(first: 10) {
        edges {
          node {
            id
            title
            sku
            price {
              amount
              currencyCode
            }
            availableForSale
            selectedOptions {
              name
              value
            }
          }
        }
      }
      options {
        name
        values
      }
      roamCode: metafield(namespace: "roam", key: "product_code") {
        value
      }
      regionCodes: metafield(namespace: "roam", key: "region_codes") {
        value
      }
      dataBytes: metafield(namespace: "roam", key: "data_bytes") {
        value
      }
      dataDisplay: metafield(namespace: "roam", key: "data_display") {
        value
      }
      durationAmount: metafield(namespace: "roam", key: "duration_amount") {
        value
      }
      durationUnit: metafield(namespace: "roam", key: "duration_unit") {
        value
      }
      durationDisplay: metafield(namespace: "roam", key: "duration_display") {
        value
      }
      networkCoverage: metafield(namespace: "roam", key: "network_coverage") {
        value
      }
      networkType: metafield(namespace: "roam", key: "network_type") {
        value
      }
      activationMethod: metafield(namespace: "roam", key: "activation_method") {
        value
      }
      speed: metafield(namespace: "roam", key: "speed") {
        value
      }
      locationFlags: metafield(namespace: "roam", key: "location_flags") {
        value
      }
    }
  }
`;
