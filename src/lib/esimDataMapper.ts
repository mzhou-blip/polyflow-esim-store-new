import { Database } from "@/integrations/supabase/types";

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
  roamStatus?: string;
  iccid: string;
  lpaString: string;
  smdpAddress?: string;
  iosActivationCode?: string;
  qrCodeUrl?: string;
  displayId?: string;
  dataRemainingBytes?: number;
  usageData?: any;
  purchasedAt: string;
  activatedAt?: string;
  expiresAt?: string;
  lastSyncedAt?: string;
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

// Determine eSIM status based on various flags and dates
export function determineStatus(
  roamStatus?: string,
  activatedAt?: string | null,
  expiresAt?: string | null,
  dataRemainingBytes?: number | null
): string {
  // If expired by date
  if (expiresAt && new Date(expiresAt) < new Date()) {
    return 'expired';
  }

  // If no data remaining
  if (dataRemainingBytes !== undefined && dataRemainingBytes !== null && dataRemainingBytes <= 0) {
    return 'depleted';
  }

  // If activated
  if (activatedAt) {
    return 'active';
  }

  // Check Roam status
  if (roamStatus) {
    const status = roamStatus.toLowerCase();
    if (status.includes('active') || status.includes('installed')) {
      return 'active';
    }
    if (status.includes('expired')) {
      return 'expired';
    }
    if (status.includes('error') || status.includes('failed')) {
      return 'failed';
    }
  }

  // Default to pending
  return 'pending';
}

// Map Roam API item data to ParsedESimProfile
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
      roamStatus: profile.status,
      iccid: profile.iccid,
      lpaString: profile.lpa,
      smdpAddress: activationData.smdpAddress,
      iosActivationCode: activationData.iosActivationCode,
      qrCodeUrl: profile.qrCode || profile.qrCodeUrl,
      displayId: profile.displayId || profile.iccid.slice(-8),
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
