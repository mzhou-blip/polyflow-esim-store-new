import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SHOPIFY_API_VERSION = '2025-07';
const SHOPIFY_ADMIN_TOKEN = Deno.env.get('SHOPIFY_ADMIN_ACCESS_TOKEN');
const SHOPIFY_STORE_DOMAIN = Deno.env.get('SHOPIFY_STORE_PERMANENT_DOMAIN');

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { countries } = await req.json();

    if (!countries || !Array.isArray(countries)) {
      throw new Error('Countries array is required');
    }

    interface CountryData {
      name: string;
      imageUrl?: string;
      minPrice?: number;
      bestNetwork?: string;
    }

    // Support both string array (legacy) and object array with metadata
    const normalizedCountries: CountryData[] = countries.map(c => 
      typeof c === 'string' ? { name: c, imageUrl: '' } : c
    );

    if (!SHOPIFY_STORE_DOMAIN || !SHOPIFY_ADMIN_TOKEN) {
      throw new Error('Missing Shopify configuration');
    }

    console.log(`Creating Smart Collections for ${normalizedCountries.length} countries...`);

    const results = {
      created: [] as string[],
      existing: [] as string[],
      errors: [] as string[]
    };

    // Helper function to update collection metafields
    async function updateCollectionMetafields(
      collectionId: string, 
      minPrice?: number, 
      bestNetwork?: string
    ) {
      if (!minPrice && !bestNetwork) return; // Skip if no metadata
      if (!SHOPIFY_STORE_DOMAIN || !SHOPIFY_ADMIN_TOKEN) {
        console.error('Missing Shopify configuration for metafield update');
        return;
      }

      const metafields = [];
      
      if (minPrice) {
        metafields.push({
          namespace: 'custom',
          key: 'min_price',
          type: 'number_decimal',
          value: minPrice.toString()
        });
      }
      
      if (bestNetwork) {
        metafields.push({
          namespace: 'custom',
          key: 'best_network',
          type: 'single_line_text_field',
          value: bestNetwork
        });
      }

      const mutation = `
        mutation updateCollectionMetafields($input: CollectionInput!) {
          collectionUpdate(input: $input) {
            collection {
              id
            }
            userErrors {
              field
              message
            }
          }
        }
      `;

      const variables = {
        input: {
          id: collectionId,
          metafields: metafields
        }
      };

      const response = await fetch(
        `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN,
          },
          body: JSON.stringify({ query: mutation, variables }),
        }
      );

      const data = await response.json();
      
      if (data.errors || data.data?.collectionUpdate?.userErrors?.length > 0) {
        console.error(`Failed to update metafields for ${collectionId}:`, 
          data.errors || data.data.collectionUpdate.userErrors);
      } else {
        console.log(`✅ Metafields updated for ${collectionId}`);
      }
    }

    // Create a Smart Collection for each country
    for (const countryData of normalizedCountries) {
      try {
        const country = countryData.name;
        console.log(`Creating collection for: ${country}`, countryData.imageUrl ? 'with image' : 'without image');
        
        const handle = `esim-${country.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        const title = `${country} eSIMs`;

        const mutation = `
          mutation createSmartCollection($input: CollectionInput!) {
            collectionCreate(input: $input) {
              collection {
                id
                title
                handle
              }
              userErrors {
                field
                message
              }
            }
          }
        `;

        const collectionInput: any = {
          title,
          handle,
          ruleSet: {
            appliedDisjunctively: false,
            rules: [
              {
                column: "TAG",
                relation: "EQUALS",
                condition: country
              }
            ]
          },
          sortOrder: "BEST_SELLING"
        };

        // Add image if provided
        if (countryData.imageUrl) {
          collectionInput.image = {
            src: countryData.imageUrl
          };
        }

        const variables = {
          input: collectionInput
        };

        const response = await fetch(
          `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN,
            },
            body: JSON.stringify({
              query: mutation,
              variables,
            }),
          }
        );

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await response.json();

        if (data.errors) {
          console.error(`GraphQL errors for ${country}:`, data.errors);
          results.errors.push(`${country}: ${data.errors.map((e: any) => e.message).join(', ')}`);
          continue;
        }

        const userErrors = data.data?.collectionCreate?.userErrors || [];
        
        if (userErrors.length > 0) {
          // Check if it's a duplicate handle error
          const isDuplicate = userErrors.some((err: any) => 
            err.message.includes('handle') || 
            err.message.includes('already') ||
            err.message.includes('taken')
          );
          
          if (isDuplicate) {
            console.log(`Collection already exists: ${country}`);
            results.existing.push(country);
          } else {
            console.error(`User errors for ${country}:`, userErrors);
            results.errors.push(`${country}: ${userErrors.map((e: any) => e.message).join(', ')}`);
          }
          continue;
        }

        const collection = data.data?.collectionCreate?.collection;
        if (collection) {
          console.log(`✓ Created collection: ${collection.title} (${collection.handle})`);
          results.created.push(country);
          
          // Update metafields if provided
          if (collection.id) {
            await updateCollectionMetafields(
              collection.id,
              countryData.minPrice,
              countryData.bestNetwork
            );
          }
        }

      } catch (error) {
        console.error(`Error creating collection for ${countryData.name}:`, error);
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        results.errors.push(`${countryData.name}: ${errorMessage}`);
      }

      // Small delay to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    console.log('Collection creation complete:', results);

    return new Response(
      JSON.stringify({
        success: true,
        results,
      summary: {
        total: normalizedCountries.length,
        created: results.created.length,
        existing: results.existing.length,
        errors: results.errors.length
      }
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );

  } catch (error) {
    console.error('Error in shopify-create-collections:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
