import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { listProducts } from '../_shared/roam-api-client.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface RoamProduct {
  code: string
  name: string
  price: number
  retailPrice: number
  currency: string
  dataBytes: number
  duration: { amount: number; unit: string }
  region: string
  coverage_areas: string[]
  speed: string | null
  networkType: string | null
  activationMethod: string | null
  locationNetworkList: Array<{
    locationCode: string
    locationLogo: string
    locationName: string
    operatorList: Array<{
      operatorName: string
      networkType: string
    }>
  }>
}

Deno.serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    console.log('📦 Fetching all products from Roam API...')

    // Fetch first page to get pagination info
    const firstPage = await listProducts(1, 50)
    
    if (!firstPage.success) {
      throw new Error('Failed to fetch first page from Roam API')
    }

    const pagination = firstPage.data.pagination
    const totalPages = pagination.totalPages
    const allProducts: RoamProduct[] = [...firstPage.data.products]

    console.log(`📊 Total products: ${pagination.total}, pages: ${totalPages}`)

    // Fetch remaining pages if there are any
    if (totalPages > 1) {
      const pagePromises = []
      for (let page = 2; page <= totalPages; page++) {
        pagePromises.push(listProducts(page, 50))
      }

      const remainingPages = await Promise.all(pagePromises)
      
      for (const pageData of remainingPages) {
        if (pageData.success && pageData.data.products) {
          allProducts.push(...pageData.data.products)
        }
      }
    }

    console.log(`✅ Successfully fetched ${allProducts.length} products from Roam API`)

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          products: allProducts,
          total: allProducts.length
        }
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    )

  } catch (error) {
    console.error('❌ Error fetching products from Roam:', error)
    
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
