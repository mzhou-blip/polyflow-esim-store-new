/**
 * Regional image URLs from Wikimedia Commons
 * All images are freely licensed and hosted on reliable CDN
 */

export const REGIONAL_IMAGES: Record<string, string> = {
  'Europe': 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/44/Europe_orthographic_Caucasus_Urals_boundary_%28with_borders%29.svg/1200px-Europe_orthographic_Caucasus_Urals_boundary_%28with_borders%29.svg.png',
  'Asia': 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/80/Asia_%28orthographic_projection%29.svg/1200px-Asia_%28orthographic_projection%29.svg.png',
  'Africa': 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/86/Africa_%28orthographic_projection%29.svg/1200px-Africa_%28orthographic_projection%29.svg.png',
  'Caribbean': 'https://upload.wikimedia.org/wikipedia/commons/9/9f/Map_of_the_Caribbean.png',
  'Central America': 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a4/Central_America_%28orthographic_projection%29.svg/1200px-Central_America_%28orthographic_projection%29.svg.png',
  'Middle East': 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/3f/Middle_East_%28orthographic_projection%29.svg/1200px-Middle_East_%28orthographic_projection%29.svg.png',
  'North America': 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/03/Northern_America_including_Mexico_%28orthographic_projection%29.svg/1200px-Northern_America_including_Mexico_%28orthographic_projection%29.svg.png',
  'South America': 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/0f/South_America_%28orthographic_projection%29.svg/1200px-South_America_%28orthographic_projection%29.svg.png',
  'Oceania': 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/8e/Oceania_%28orthographic_projection%29.svg/1200px-Oceania_%28orthographic_projection%29.svg.png',
};

/**
 * Get image URL for a region/country
 * @param regionName - The name of the region or country
 * @param isGlobal - Whether this is the global collection
 * @param productImageUrl - Fallback image from product (used for Global and single countries)
 * @returns Image URL to use for the collection
 */
export function getCollectionImageUrl(
  regionName: string,
  isGlobal: boolean,
  productImageUrl?: string
): string {
  // For Global collection, use the product image
  if (isGlobal) {
    return productImageUrl || 'https://images.unsplash.com/photo-1526778548025-fa2f459cd5c1?w=800&h=600&fit=crop';
  }

  // For multi-region collections, use Wikimedia images
  if (REGIONAL_IMAGES[regionName]) {
    return REGIONAL_IMAGES[regionName];
  }

  // For single countries, use Flagpedia CDN
  // This assumes country code is available in the calling context
  // For now, return product image as fallback
  return productImageUrl || 'https://images.unsplash.com/photo-1526778548025-fa2f459cd5c1?w=800&h=600&fit=crop';
}

/**
 * Get Flagpedia URL for a country code
 * @param countryCode - Two-letter country code (lowercase)
 * @returns Flagpedia URL
 */
export function getFlagImageUrl(countryCode: string): string {
  return `https://flagcdn.com/w640/${countryCode.toLowerCase()}.png`;
}
