import { toast } from "sonner";

// Shopify configuration
export const SHOPIFY_API_VERSION = '2025-07';
export const SHOPIFY_STORE_PERMANENT_DOMAIN = import.meta.env.VITE_SHOPIFY_STORE_PERMANENT_DOMAIN || 'store-quest-build-4vlqi.myshopify.com';
export const SHOPIFY_STOREFRONT_URL = `https://${SHOPIFY_STORE_PERMANENT_DOMAIN}/api/${SHOPIFY_API_VERSION}/graphql.json`;
export const SHOPIFY_STOREFRONT_TOKEN = import.meta.env.VITE_SHOPIFY_STOREFRONT_TOKEN || 'ed5feb2c888f7e1586e85ea0dda64255';

// TypeScript types
export interface ShopifyProduct {
  node: {
    id: string;
    title: string;
    description: string;
    handle: string;
    tags: string[];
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
    collections?: {
      edges: Array<{
        node: {
          handle: string;
          title: string;
        };
      }>;
    };
  };
}

export interface ShopifyCollection {
  node: {
    id: string;
    title: string;
    handle: string;
    description: string;
    image?: {
      url: string;
      altText: string | null;
    };
    minPrice?: {
      value: string;
    };
    bestNetwork?: {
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

// Search products by query (SKU, title, metafields, etc.)
export const PRODUCTS_SEARCH_QUERY = `
  query SearchProducts($query: String!, $first: Int = 5) {
    products(first: $first, query: $query) {
      edges {
        node {
          id
          title
          description
          handle
          tags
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
          collections(first: 10) {
            edges {
              node {
                handle
                title
              }
            }
          }
        }
      }
    }
  }
`;

// Fetch single product by ID
export const PRODUCT_BY_ID_QUERY = `
  query GetProductById($id: ID!) {
    product(id: $id) {
      id
      title
      description
      handle
      tags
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
    }
  }
`;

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
          tags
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
        }
      }
    }
  }
`;

// Fetch products query with pagination support
export const PRODUCTS_QUERY_PAGINATED = `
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
          description
          handle
          tags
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
      tags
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
      collections(first: 5) {
        edges {
          node {
            handle
            title
          }
        }
      }
    }
  }
`;

// ============= SHOPIFY CART API QUERIES =============

// Query to fetch existing cart by ID
export const CART_QUERY = `
  query GetCart($cartId: ID!) {
    cart(id: $cartId) {
      id
      checkoutUrl
      totalQuantity
      cost {
        totalAmount {
          amount
          currencyCode
        }
      }
      lines(first: 100) {
        edges {
          node {
            id
            quantity
            merchandise {
              ... on ProductVariant {
                id
                title
                sku
                price {
                  amount
                  currencyCode
                }
                product {
                  id
                  title
                  handle
                  description
                  images(first: 1) {
                    edges {
                      node {
                        url
                        altText
                      }
                    }
                  }
                }
                selectedOptions {
                  name
                  value
                }
              }
            }
          }
        }
      }
    }
  }
`;

// Mutation to create a new cart
export const CART_CREATE_MUTATION = `
  mutation cartCreate($input: CartInput!) {
    cartCreate(input: $input) {
      cart {
        id
        checkoutUrl
        totalQuantity
        cost {
          totalAmount {
            amount
            currencyCode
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

// Mutation to add lines to existing cart
export const CART_LINES_ADD_MUTATION = `
  mutation cartLinesAdd($cartId: ID!, $lines: [CartLineInput!]!) {
    cartLinesAdd(cartId: $cartId, lines: $lines) {
      cart {
        id
        totalQuantity
        checkoutUrl
        lines(first: 100) {
          edges {
            node {
              id
              quantity
              merchandise {
                ... on ProductVariant {
                  id
                }
              }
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

// Mutation to update line quantities
export const CART_LINES_UPDATE_MUTATION = `
  mutation cartLinesUpdate($cartId: ID!, $lines: [CartLineUpdateInput!]!) {
    cartLinesUpdate(cartId: $cartId, lines: $lines) {
      cart {
        id
        totalQuantity
        lines(first: 100) {
          edges {
            node {
              id
              quantity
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

// Mutation to remove lines from cart
export const CART_LINES_REMOVE_MUTATION = `
  mutation cartLinesRemove($cartId: ID!, $lineIds: [ID!]!) {
    cartLinesRemove(cartId: $cartId, lineIds: $lineIds) {
      cart {
        id
        totalQuantity
      }
      userErrors {
        field
        message
      }
    }
  }
`;

// Mutation to update buyer identity (for logged-in users)
export const CART_BUYER_IDENTITY_UPDATE_MUTATION = `
  mutation cartBuyerIdentityUpdate($cartId: ID!, $buyerIdentity: CartBuyerIdentityInput!) {
    cartBuyerIdentityUpdate(cartId: $cartId, buyerIdentity: $buyerIdentity) {
      cart {
        id
        buyerIdentity {
          email
        }
      }
      userErrors {
        field
        message
      }
    }
  }
`;

// Fetch all collections with metafields
export const COLLECTIONS_QUERY = `
  query GetCollections($first: Int!, $after: String) {
    collections(first: $first, after: $after) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          id
          title
          handle
          description
          image {
            url
            altText
          }
          minPrice: metafield(namespace: "custom", key: "min_price") {
            value
          }
          bestNetwork: metafield(namespace: "custom", key: "best_network") {
            value
          }
        }
      }
    }
  }
`;

// Fetch products from a collection with pagination
export const COLLECTION_PRODUCTS_QUERY = `
  query GetCollectionProducts($handle: String!, $first: Int!, $after: String) {
    collection(handle: $handle) {
      id
      title
      products(first: $first, after: $after) {
        pageInfo {
          hasNextPage
          endCursor
        }
        edges {
          node {
            id
            title
            description
            handle
            tags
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
          }
        }
      }
    }
  }
`;
