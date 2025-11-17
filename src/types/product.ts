export interface Operator {
  networkType: string;
  operatorName: string;
}

export interface LocationNetwork {
  locationCode: string;
  locationLogo: string;
  locationName: string;
  operatorList: Operator[];
}

export interface Duration {
  amount: number;
  unit: string;
}

export interface Product {
  code: string;
  name: string;
  price: number;
  currency: string;
  dataBytes: number;
  duration: Duration;
  region: string;
  speed: string | null;
  networkType: string | null;
  activationMethod: string | null;
  locationNetworkList: LocationNetwork[];
}

export interface RegionGroup {
  regionKey: string;
  displayName: string;
  primaryFlag: string;
  regionCodes: string[];
  coverage: LocationNetwork[];
  products: any[]; // ShopifyProduct objects stored here
  productCount?: number;
  minPrice: number;
  isMultiRegion: boolean;
  countryCount: number;
  image?: string;
  bestNetwork?: string;
  handle?: string;
}
