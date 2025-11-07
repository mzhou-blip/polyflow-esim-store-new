// Shared utility functions for eSIM data processing in Deno edge functions

export interface ParsedLPA {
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

// Parse LPA string format: LPA:1$SM-DP+_ADDRESS$ACTIVATION_CODE
export function parseLPA(lpaString: string): ParsedLPA {
  const result: ParsedLPA = {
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

// determineStatus function removed - we now use Roam status directly

// Format data display
export function formatDataDisplay(amount: number, unit: string): string {
  return `${amount} ${unit}`;
}

// Format duration display
export function formatDurationDisplay(amount: number, unit: string): string {
  const unitName = unit === 'DAY' ? 'Day' : 'Month';
  return `${amount} ${unitName}${amount > 1 ? 's' : ''}`;
}

// Format bytes to readable format
export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  
  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
}
