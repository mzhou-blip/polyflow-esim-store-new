// SKU format: {REGION}-{DATA}-{DURATION}
// Examples: CA-100MB-7D, US-1GB-30D, GLOBAL-5GB-15D

interface ParsedSKU {
  regionCode: string;
  dataAmount: number;
  dataUnit: string;
  dataBytes: number;
  durationAmount: number;
  durationUnit: string;
}

export function parseSKU(sku: string): ParsedSKU | null {
  // Match patterns like: CA-100MB-7D, US-1GB-30D
  const match = sku.match(/^([A-Z]+)-(\d+)(MB|GB)-(\d+)(D|M)$/i);
  
  if (!match) return null;
  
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
    durationUnit: durationUnit.toUpperCase() === 'D' ? 'DAY' : 'MONTH'
  };
}

export function formatDataDisplay(dataAmount: number, dataUnit: string): string {
  return `${dataAmount} ${dataUnit}`;
}

export function formatDurationDisplay(amount: number, unit: string): string {
  const unitName = unit === 'DAY' ? 'Day' : 'Month';
  return `${amount} ${unitName}${amount > 1 ? 's' : ''}`;
}

// Map region codes to flag image paths
export function getRegionFlags(regionCode: string): string {
  // For single regions, return one flag
  if (regionCode.length === 2) {
    return `https://flagcdn.com/w80/${regionCode.toLowerCase()}.png`;
  }
  
  // For multi-region codes (AFRICA, ASIA, etc.), return empty
  // These will need manual configuration later
  return '';
}

// Get network coverage stub (empty initially, can be populated later)
export function getNetworkCoverageStub(regionCode: string): string {
  // Return empty array as JSON string
  // Can be populated with real data later
  return JSON.stringify([]);
}
