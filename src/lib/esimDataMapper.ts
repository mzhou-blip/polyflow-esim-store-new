import { Database } from "@/integrations/supabase/types";

// Database type for eSIM profiles table
export type ESimProfileRow = Database['public']['Tables']['esim_profiles']['Row'];

// Type definitions
export interface ParsedActivationCode {
  lpaString: string;
  smdpAddress: string;
  iosActivationCode: string;
}

export interface ParsedProductCode {
  regionCode: string;
  dataAmount: number;
  dataUnit: string;
  dataBytes: number;
  durationAmount: number;
  durationUnit: string;
}

export interface ParsedESimProfile {
  id?: string;
  userId: string;
  orderId: string;
  productTitle: string;
  productCode: string;
  region: string;
  regionCode: string;
  dataAmount: number;
  dataUnit: string;
  durationAmount: number;
  durationUnit: string;
  priceAmount: number;
  priceCurrency: string;
  status: string;
  iccid: string;
  lpaString: string;
  smdpAddress?: string;
  iosActivationCode?: string;
  qrCodeUrl?: string;
  dataRemainingBytes?: number;
  usageData?: any;
  purchasedAt: string;
  activatedAt?: string;
  expiresAt?: string;
  lastSyncedAt?: string;
  shopifyOrderNumber?: string;
}

export interface ProductESimGroup {
  productCode: string;
  productTitle: string;
  region: string;
  dataDisplay: string;
  durationDisplay: string;
  priceAmount: number;
  priceCurrency: string;
  esims: ParsedESimProfile[];
  totalCount: number;
  activeCount: number;
  pendingCount: number;
}

// Parse LPA string format: LPA:1$SM-DP+_ADDRESS$ACTIVATION_CODE
export function parseActivationCode(lpaString: string): ParsedActivationCode {
  const result: ParsedActivationCode = {
    lpaString,
    smdpAddress: '',
    iosActivationCode: '',
  };

  if (!lpaString || !lpaString.startsWith('LPA:')) {
    return result;
  }

  // Split by $ delimiter
  const parts = lpaString.split('$');
  
  if (parts.length >= 2) {
    // First part after LPA:1 is the SM-DP+ address
    result.smdpAddress = parts[1] || '';
  }
  
  if (parts.length >= 3) {
    // Second part is the iOS activation code
    result.iosActivationCode = parts[2] || '';
  }

  return result;
}

// Parse product code format: REGION-DATA-DURATION (e.g., "US-500MB-7D")
export function parseProductCode(productCode: string): ParsedProductCode | null {
  // Match patterns like: CA-100MB-7D, US-1GB-30D, GLOBAL-5GB-15D
  const match = productCode.match(/^([A-Z]+)-(\d+)(MB|GB)-(\d+)(D|M)$/i);
  
  if (!match) {
    return null;
  }
  
  const [, regionCode, dataAmountStr, dataUnit, durationAmountStr, durationUnit] = match;
  
  const dataAmount = parseInt(dataAmountStr);
  const dataBytes = dataUnit.toUpperCase() === 'GB' 
    ? dataAmount * 1024 * 1024 * 1024 
    : dataAmount * 1024 * 1024;
  
  return {
    regionCode: regionCode.toUpperCase(),
    dataAmount,
    dataUnit: dataUnit.toUpperCase(),
    dataBytes,
    durationAmount: parseInt(durationAmountStr),
    durationUnit: durationUnit.toUpperCase() === 'D' ? 'DAY' : 'MONTH',
  };
}

/**
 * Determine eSIM status based on multiple factors
 * Maps Roam API statuses to our internal status
 * 
 * Roam API Statuses:
 * - new: eSIM created, not yet activated
 * - onboard: eSIM is being provisioned
 * - in-use: eSIM is active and in use
 * - used up: All data has been consumed
 * - expired: Validity period has ended
 * - canceled: Order was canceled
 * - suspended: Temporarily suspended
 * - revoked: Permanently revoked
 * 
 * Internal Statuses:
 * - pending: Ready to activate
 * - active: Currently active
 * - expired: Validity period ended
 * - depleted: All data used
 * - failed: Error or revoked
 * 
 * Priority: expired > depleted > active > failed > pending
 */
export function determineStatus(
  roamStatus?: string,
  activatedAt?: string | null,
  expiresAt?: string | null,
  dataRemainingBytes?: number | null
): string {
  const now = new Date();
  
  // Map Roam statuses first
  if (roamStatus) {
    const normalizedStatus = roamStatus.toLowerCase();
    
    // Failed states
    if (['canceled', 'cancelled', 'suspended', 'revoked'].includes(normalizedStatus)) {
      return 'failed';
    }
    
    // Expired state
    if (normalizedStatus === 'expired') {
      return 'expired';
    }
    
    // Depleted state
    if (normalizedStatus === 'used up') {
      return 'depleted';
    }
    
    // Active states
    if (['in-use', 'onboard'].includes(normalizedStatus)) {
      return 'active';
    }
  }
  
  // Check expiration by date
  if (expiresAt) {
    const expiryDate = new Date(expiresAt);
    if (expiryDate < now) {
      return 'expired';
    }
  }
  
  // Check data depletion
  if (dataRemainingBytes !== null && dataRemainingBytes !== undefined && dataRemainingBytes <= 0) {
    return 'depleted';
  }
  
  // Check if activated and has data/time remaining
  if (activatedAt) {
    return 'active';
  }
  
  // Default to pending (new status or not yet activated)
  return 'pending';
}

/**
 * Get human-readable description for eSIM status
 */
export function getStatusDescription(status: string): string {
  const descriptions: Record<string, string> = {
    pending: "eSIM is ready to activate. Scan QR code to install.",
    active: "eSIM is installed and active",
    expired: "eSIM validity period has ended",
    depleted: "All data has been used",
    failed: "There was an error with this eSIM"
  };
  return descriptions[status] || "Unknown status";
}

/**
 * Transform database record (snake_case) to UI format (camelCase)
 * Use this when reading from esim_profiles table
 * 
 * @param record - Database record from esim_profiles table (can include joined order data)
 * @returns ParsedESimProfile for UI consumption
 */
export function mapDatabaseToUI(record: any): ParsedESimProfile {
  // Extract shopify_order_number from joined orders table if available
  const shopifyOrderNumber = record.orders?.shopify_order_number || undefined;
  
  return {
    id: record.id,
    userId: record.user_id,
    orderId: record.order_id,
    productTitle: record.product_title,
    productCode: record.product_code,
    region: record.region,
    regionCode: record.region_code || '',
    dataAmount: Number(record.data_amount),
    dataUnit: record.data_unit,
    durationAmount: record.duration_amount,
    durationUnit: record.duration_unit,
    priceAmount: Number(record.price_amount),
    priceCurrency: record.price_currency,
    status: record.status,
    iccid: record.iccid,
    lpaString: record.lpa_string,
    smdpAddress: record.smdp_address || undefined,
    iosActivationCode: record.ios_activation_code || undefined,
    qrCodeUrl: record.qr_code_url || undefined,
    dataRemainingBytes: record.data_remaining_bytes || undefined,
    usageData: record.usage_data,
    purchasedAt: record.purchased_at,
    activatedAt: record.activated_at || undefined,
    expiresAt: record.expires_at || undefined,
    lastSyncedAt: record.last_synced_at || undefined,
    shopifyOrderNumber,
  };
}

/**
 * Map Roam API item data to ParsedESimProfile
 * 
 * ⚠️ USE THIS FOR: Raw Roam API responses (has profile.lpa, camelCase fields)
 * ⚠️ DO NOT USE FOR: Database records (use mapDatabaseToUI instead)
 * 
 * This function parses raw data from Roam API endpoints and transforms
 * it into our internal format. It expects nested objects and unparsed fields.
 * 
 * @param item - Raw item from Roam API response
 * @param orderId - Our database order ID
 * @param userId - User ID who owns the order
 * @param orderDate - Order creation date
 * @returns ParsedESimProfile or null if parsing fails
 */
export function mapRoamItemToProfile(
  item: any,
  orderId: string,
  userId: string,
  orderDate: string
): ParsedESimProfile | null {
  try {
    // Extract eSIM profile data from Roam item
    const profile = item.esimProfile || item;
    
    if (!profile.iccid || !profile.lpa) {
      console.error('Missing required eSIM data:', { iccid: profile.iccid, lpa: profile.lpa });
      return null;
    }

    // Parse activation code
    const activationData = parseActivationCode(profile.lpa);
    
    // Parse product code if available
    const productCode = item.productCode || item.code || '';
    const parsedProduct = parseProductCode(productCode);

    // Determine status
    const status = determineStatus(
      profile.status,
      profile.activatedAt,
      profile.expiresAt,
      profile.dataRemainingBytes
    );

    const esimProfile: ParsedESimProfile = {
      userId,
      orderId,
      productTitle: item.productName || item.name || 'eSIM Plan',
      productCode,
      region: parsedProduct?.regionCode || item.region || 'UNKNOWN',
      regionCode: parsedProduct?.regionCode || item.regionCode || '',
      dataAmount: parsedProduct?.dataAmount || item.dataAmount || 0,
      dataUnit: parsedProduct?.dataUnit || 'MB',
      durationAmount: parsedProduct?.durationAmount || item.durationAmount || 0,
      durationUnit: parsedProduct?.durationUnit || 'DAY',
      priceAmount: item.price || item.amount || 0,
      priceCurrency: item.currency || 'USD',
      status,
      iccid: profile.iccid,
      lpaString: profile.lpa,
      smdpAddress: activationData.smdpAddress,
      iosActivationCode: activationData.iosActivationCode,
      qrCodeUrl: profile.qrCode || profile.qrCodeUrl,
      dataRemainingBytes: profile.dataRemainingBytes,
      usageData: profile.usageData,
      purchasedAt: orderDate,
      activatedAt: profile.activatedAt || null,
      expiresAt: profile.expiresAt || null,
      lastSyncedAt: new Date().toISOString(),
    };

    return esimProfile;
  } catch (error) {
    console.error('Error mapping Roam item to profile:', error, item);
    return null;
  }
}

// Group eSIMs by product code
export function groupESimsByProduct(esims: ParsedESimProfile[]): ProductESimGroup[] {
  const groups = new Map<string, ProductESimGroup>();

  for (const esim of esims) {
    const key = esim.productCode;
    
    if (!groups.has(key)) {
      groups.set(key, {
        productCode: esim.productCode,
        productTitle: esim.productTitle,
        region: esim.region,
        dataDisplay: formatDataDisplay(esim.dataAmount, esim.dataUnit),
        durationDisplay: formatDurationDisplay(esim.durationAmount, esim.durationUnit),
        priceAmount: esim.priceAmount,
        priceCurrency: esim.priceCurrency,
        esims: [],
        totalCount: 0,
        activeCount: 0,
        pendingCount: 0,
      });
    }

    const group = groups.get(key)!;
    group.esims.push(esim);
    group.totalCount++;
    
    if (esim.status === 'active') {
      group.activeCount++;
    } else if (esim.status === 'pending') {
      group.pendingCount++;
    }
  }

  return Array.from(groups.values());
}

// Utility: Format data display
export function formatDataDisplay(amount: number, unit: string): string {
  return `${amount} ${unit}`;
}

// Utility: Format duration display
export function formatDurationDisplay(amount: number, unit: string): string {
  const unitName = unit === 'DAY' ? 'Day' : 'Month';
  return `${amount} ${unitName}${amount > 1 ? 's' : ''}`;
}

// Utility: Get status badge variant
export function getStatusBadgeVariant(status: string): 'default' | 'secondary' | 'destructive' | 'outline' {
  switch (status) {
    case 'active':
      return 'default';
    case 'pending':
      return 'secondary';
    case 'expired':
    case 'depleted':
    case 'failed':
      return 'destructive';
    default:
      return 'outline';
  }
}

// Utility: Get status display text
export function getStatusDisplayText(status: string): string {
  switch (status) {
    case 'active':
      return 'Active';
    case 'pending':
      return 'Pending';
    case 'expired':
      return 'Expired';
    case 'depleted':
      return 'Data Depleted';
    case 'failed':
      return 'Failed';
    default:
      return status.charAt(0).toUpperCase() + status.slice(1);
  }
}

// Utility: Get region flag URL
export function getRegionFlagUrl(regionCode: string): string {
  if (!regionCode || regionCode.length !== 2) {
    return '';
  }
  return `https://flagcdn.com/w80/${regionCode.toLowerCase()}.png`;
}

// Utility: Format bytes to readable format
export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  
  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
}
