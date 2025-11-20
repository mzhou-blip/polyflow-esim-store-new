// Centralized Roam API client with error handling, timeout, and retry logic

export const ROAM_API_BASE_URL = Deno.env.get('ROAM_PARTNER_API_BASE_URL') || 'https://ujdklmbaipwtqobrvban.supabase.co/functions/v1/api-gateway'

interface RoamRequestOptions {
  endpoint: string
  method?: 'GET' | 'POST'
  body?: any
  timeout?: number
  retries?: number
}

/**
 * Centralized Roam API request handler
 * - Handles authentication with X-API-Key
 * - Validates response structure (checks success field)
 * - Implements 30-second timeout
 * - Retries failed requests with exponential backoff
 * - Handles 429 rate limit responses
 */
export async function roamApiRequest<T = any>(options: RoamRequestOptions): Promise<T> {
  const {
    endpoint,
    method = 'GET',
    body,
    timeout = 30000, // 30 second timeout
    retries = 2
  } = options

  const roamApiKey = Deno.env.get('ROAM_API_KEY')
  if (!roamApiKey) {
    throw new Error('ROAM_API_KEY not configured')
  }

  let lastError: Error | null = null

  // Retry loop
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      if (attempt > 0) {
        // Exponential backoff: 1s, 2s, 4s
        const delay = Math.pow(2, attempt - 1) * 1000
        console.log(`⏳ Retry attempt ${attempt} after ${delay}ms delay`)
        await new Promise(resolve => setTimeout(resolve, delay))
      }

      // Create abort controller for timeout
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), timeout)

      try {
        const response = await fetch(`${ROAM_API_BASE_URL}${endpoint}`, {
          method,
          headers: {
            'X-API-Key': roamApiKey,
            'Content-Type': 'application/json'
          },
          body: body ? JSON.stringify(body) : undefined,
          signal: controller.signal
        })

        clearTimeout(timeoutId)

        // Handle rate limiting
        if (response.status === 429) {
          const retryAfter = response.headers.get('Retry-After')
          const delay = retryAfter ? parseInt(retryAfter) * 1000 : 5000
          console.warn(`⚠️ Rate limited, retrying after ${delay}ms`)
          await new Promise(resolve => setTimeout(resolve, delay))
          continue
        }

        // Handle other HTTP errors
        if (!response.ok) {
          const errorText = await response.text()
          throw new Error(`Roam API error ${response.status}: ${errorText}`)
        }

        const data = await response.json()

        // Validate response structure
        if (!data.success) {
          throw new Error(`Roam API returned success=false: ${JSON.stringify(data)}`)
        }

        return data

      } finally {
        clearTimeout(timeoutId)
      }

    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error))

      // Don't retry on abort (timeout) or validation errors
      if (error instanceof Error && error.name === 'AbortError') {
        console.error(`❌ Request timeout after ${timeout}ms`)
        break
      }

      console.error(`❌ Attempt ${attempt + 1} failed:`, error)
    }
  }

  throw lastError || new Error('Roam API request failed')
}

/**
 * Get eSIM status by ICCID
 */
export async function getEsimStatus(iccid: string) {
  return roamApiRequest({
    endpoint: `/v1/esims/${iccid}`,
    method: 'GET'
  })
}

/**
 * Get order details by Roam order ID
 */
export async function getOrder(roamOrderId: string) {
  return roamApiRequest({
    endpoint: `/v1/orders/${roamOrderId}`,
    method: 'GET'
  })
}

/**
 * Create new order
 */
export async function createOrder(payload: { idempotencyKey: string, products: any[] }) {
  return roamApiRequest({
    endpoint: '/v1/orders/create',
    method: 'POST',
    body: payload
  })
}

/**
 * List all products with pagination
 */
export async function listProducts(page: number = 1, perPage: number = 50) {
  return roamApiRequest({
    endpoint: '/v1/products/list',
    method: 'POST',
    body: { page, perPage }
  })
}
