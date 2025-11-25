import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { CheckCircle2, XCircle, Loader2, RefreshCw, FileJson, AlertTriangle, Eye, Wrench, Plus, Globe, Globe2, Image } from 'lucide-react';
import { toast } from 'sonner';
import { storefrontApiRequest, PRODUCTS_QUERY, PRODUCTS_QUERY_PAGINATED, ShopifyProduct } from '@/lib/shopify';
import { generateProductImageUrl, getBestNetworkType } from '@/lib/productDataUtils';
import { supabase } from '@/integrations/supabase/client';
import { getCollectionImageUrl, getFlagImageUrl, REGIONAL_IMAGES } from '@/lib/regionalImages';
import { Header } from '@/components/Header';

interface JsonProduct {
  code: string;
  name: string;
  price: number;
  retailPrice: number; // Retail price from Roam API (in cents)
  currency: string;
  dataBytes: number;
  duration: {
    amount: number;
    unit: string;
  };
  region: string;
  coverage_areas: string[]; // Array of region codes
  speed: string | null;
  networkType: string | null;
  activationMethod: string | null;
  locationNetworkList: Array<{
    locationCode: string;
    locationLogo: string;
    locationName: string;
    operatorList: Array<{
      networkType: string;
      operatorName: string;
    }>;
  }>;
}

interface ProductUpdate {
  id: string;
  title: string;
  sku: string;
  status: 'pending' | 'processing' | 'success' | 'error' | 'created' | 'updated' | 'unchanged' | 'fixed';
  error?: string;
  matchedJson?: JsonProduct;
  isNewProduct?: boolean;
  hasChanges?: boolean;
  needsImageUpload?: boolean;
  needsVariantFix?: boolean;
  variantId?: string;
  imageUploaded?: boolean;
}

interface DiagnosticResult {
  productId: string;
  productTitle: string;
  handle: string;
  adminMetafields: number;
  storefrontMetafields: number;
  status: 'perfect' | 'not_linked' | 'missing_admin';
  issueDescription: string;
}

interface MetafieldDefinition {
  id: string;
  key: string;
  name: string;
  type: { name: string };
  access: { storefront: string };
}

interface ProductAnalysis {
  id: string;
  title: string;
  sku: string;
  action: 'create' | 'update' | 'unchanged';
  priority: 'high' | 'medium' | 'low';
  roamProduct?: JsonProduct;
  shopifyProduct?: any;
  changes: {
    metafields?: Array<{
      key: string;
      currentValue: string | null;
      newValue: string;
      changeType: 'added' | 'updated' | 'unchanged';
    }>;
    price?: {
      current: string;
      new: string;
      difference: number;
    };
    images?: {
      currentCount: number;
      needsUpload: boolean;
    };
    variant?: {
      requiresShipping: boolean;
      needsFix: boolean;
    };
  };
  needsImageUpload?: boolean;
  needsVariantFix?: boolean;
  variantId?: string;
  status?: 'pending' | 'syncing' | 'completed' | 'failed';
  errorMessage?: string;
}

export default function AdminMetafieldSetup() {
  const [jsonData, setJsonData] = useState<JsonProduct[]>([]);
  const [products, setProducts] = useState<ProductUpdate[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isSettingUpStorefront, setIsSettingUpStorefront] = useState(false);
  const [storefrontSetup, setStorefrontSetup] = useState(false);
  
  // Diagnostic tool states
  const [diagnosticResults, setDiagnosticResults] = useState<DiagnosticResult[]>([]);
  const [isRunningDiagnostics, setIsRunningDiagnostics] = useState(false);
  const [isFixing, setIsFixing] = useState(false);
  const [fixProgress, setFixProgress] = useState({ phase: 0, current: 0, total: 0 });
  const [definitions, setDefinitions] = useState<MetafieldDefinition[]>([]);
  const [showDefinitions, setShowDefinitions] = useState(false);
  const [isLoadingDefinitions, setIsLoadingDefinitions] = useState(false);
  const [isUploadingImages, setIsUploadingImages] = useState(false);
  const [imageProgress, setImageProgress] = useState(0);
  const [isTestMode, setIsTestMode] = useState(false);
  
  // Full sync states
  const [isSyncing, setIsSyncing] = useState(false);
  
  // Collection update states
  const [collectionsNeedingUpdate, setCollectionsNeedingUpdate] = useState<string[]>([]);
  const [isUpdatingCollections, setIsUpdatingCollections] = useState(false);
  const [updatingCollectionHandle, setUpdatingCollectionHandle] = useState<string | null>(null);
  
  // Per-row collection creation state
  const [creatingCollectionCountry, setCreatingCollectionCountry] = useState<string | null>(null);
  const [syncProgress, setSyncProgress] = useState({ 
    phase: 0, 
    phaseName: '', 
    current: 0, 
    total: 0,
    itemsPerSecond: 0,
    estimatedTimeRemaining: 0
  });
  
  // Publishing states
  const [isPublishing, setIsPublishing] = useState(false);
  const [syncAnalysis, setSyncAnalysis] = useState({
    toCreate: 0,
    toUpdate: 0,
    toFixVariants: 0,
    unchanged: 0,
    toImageUpload: 0
  });
  
  // Batch sync states
  const [currentBatchOffset, setCurrentBatchOffset] = useState(0);
  const [totalProductCount, setTotalProductCount] = useState(0);
  
  // Unfulfilled orders states
  const [unfulfilledOrders, setUnfulfilledOrders] = useState<any[]>([]);
  const [isLoadingUnfulfilled, setIsLoadingUnfulfilled] = useState(false);
  const [isRepairingOrder, setIsRepairingOrder] = useState<string | null>(null);
  
  // Order metafield definitions states
  const [isCreatingOrderMetafields, setIsCreatingOrderMetafields] = useState(false);
  const [orderMetafieldsCreated, setOrderMetafieldsCreated] = useState(false);

  // Collection metafield definitions states
  const [isCreatingCollectionMetafields, setIsCreatingCollectionMetafields] = useState(false);
  const [collectionMetafieldsCreated, setCollectionMetafieldsCreated] = useState(false);

  // No shipping bulk update states
  const [isSettingNoShipping, setIsSettingNoShipping] = useState(false);
  const [noShippingResults, setNoShippingResults] = useState<{
    updated: number;
    skipped: number;
    errors: string[];
  } | null>(null);

  // Collections management states
  const [isCreatingCollections, setIsCreatingCollections] = useState(false);
  const [collectionsProgress, setCollectionsProgress] = useState({ current: 0, total: 0 });
  const [collectionsResults, setCollectionsResults] = useState<{
    created: string[];
    existing: string[];
    errors: string[];
  }>({ created: [], existing: [], errors: [] });
  const [discoveredCountries, setDiscoveredCountries] = useState<string[]>([]);
  const [existingCollections, setExistingCollections] = useState<Array<{
    title: string;
    handle: string;
    minPrice?: { value: string; type: string } | null;
    bestNetwork?: { value: string; type: string } | null;
  }>>([]);
  const [newCollectionsNeeded, setNewCollectionsNeeded] = useState<string[]>([]);
  const [singleCountries, setSingleCountries] = useState<string[]>([]);
  const [multiRegionCountries, setMultiRegionCountries] = useState<string[]>([]);
  
  // Store collection metadata derived from products
  const [collectionMetadata, setCollectionMetadata] = useState<Record<string, {
    imageUrl: string;
    minPrice: number;
    currency: string;
    bestNetwork: string;
    productCount: number;
  }>>({});
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [showImagePreview, setShowImagePreview] = useState(false);
  
  // Orphaned products handling state
  const [autoDraftOrphaned, setAutoDraftOrphaned] = useState(true);

  // New 2-Step Sync States
  const [syncStep, setSyncStep] = useState<'idle' | 'loading' | 'analyzing' | 'ready' | 'syncing' | 'complete'>('idle');
  const [analysisResults, setAnalysisResults] = useState<{
    total: number;
    toCreate: number;
    toUpdate: number;
    unchanged: number;
    toFixVariants: number;
    priceChanges: number;
    metafieldChanges: number;
    imageUploadNeeded: number;
    products: ProductAnalysis[];
    loadedRoamProducts: JsonProduct[];
    loadedShopifyData: Map<string, any>;
  } | null>(null);
  
  // Pagination & Filters
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [filter, setFilter] = useState<'all' | 'create' | 'update' | 'unchanged' | 'price' | 'metafield' | 'images'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProducts, setSelectedProducts] = useState<Set<string>>(new Set());
  
  // Pause/Resume
  const [isPaused, setIsPaused] = useState(false);
  const [pauseRequested, setPauseRequested] = useState(false);
  const [resumeData, setResumeData] = useState<any>(null);

  const setupStorefrontAccess = async () => {
    setIsSettingUpStorefront(true);
    try {
      toast.info('Exposing metafields to Storefront API...');
      
      const { data, error } = await supabase.functions.invoke('shopify-expose-metafields-storefront');

      if (error) throw error;
      
      if (data.success) {
        toast.success('Storefront API Access Enabled', {
          description: data.message || 'All metafields are now accessible'
        });
        setStorefrontSetup(true);
      } else {
        throw new Error(data.error || 'Failed to setup storefront access');
      }
    } catch (error) {
      toast.error('Failed to expose metafields', {
        description: error instanceof Error ? error.message : 'Unknown error'
      });
    } finally {
      setIsSettingUpStorefront(false);
    }
  };

  const loadRoamProducts = async () => {
    try {
      toast.info('Loading products from Roam API...');
      
      const { data, error } = await supabase.functions.invoke('roam-list-products');
      
      if (error) throw error;
      
      if (!data.success) {
        throw new Error(data.error || 'Failed to load products from Roam API');
      }
      
      setJsonData(data.data.products);
      toast.success(`Loaded ${data.data.total} products from Roam API`);
    } catch (error) {
      toast.error('Failed to load products from Roam API', {
        description: error instanceof Error ? error.message : 'Unknown error'
      });
      console.error(error);
    }
  };

  const fetchProducts = async () => {
    if (jsonData.length === 0) {
      toast.error('Please load JSON file first');
      return;
    }

    try {
      toast.info('Loading products from Shopify...');
      
      const { data, error } = await supabase.functions.invoke('shopify-list-products', {
        body: { limit: 250 }
      });

      if (error) throw error;
      
      const productList: ProductUpdate[] = data.products.map((p: any) => {
        const sku = p.node.variants?.edges?.[0]?.node?.sku || '';
        const matchedJson = jsonData.find(jp => jp.code === sku);
        
        return {
          id: p.node.id.replace('gid://shopify/Product/', ''),
          title: p.node.title,
          sku,
          status: 'pending' as const,
          matchedJson
        };
      }).filter((p: ProductUpdate) => p.sku);
      
      const matchedCount = productList.filter(p => p.matchedJson).length;
      setProducts(productList);
      toast.success(`Loaded ${productList.length} products (${matchedCount} matched with JSON)`);
    } catch (error) {
      toast.error('Failed to load products');
      console.error(error);
    }
  };

  const generateMetafieldsFromJson = (jsonProduct: JsonProduct) => {
    // Format data display
    const dataDisplay = jsonProduct.dataBytes >= 1073741824 
      ? `${(jsonProduct.dataBytes / 1073741824).toFixed(0)}GB`
      : `${(jsonProduct.dataBytes / 1048576).toFixed(0)}MB`;

    // Format duration display
    const durationDisplay = `${jsonProduct.duration.amount} ${
      jsonProduct.duration.unit === 'DAY' ? 'Day' : 'Month'
    }${jsonProduct.duration.amount > 1 ? 's' : ''}`;

    return [
      { namespace: 'roam', key: 'product_code', value: jsonProduct.code, type: 'single_line_text_field' },
      { namespace: 'roam', key: 'region_codes', value: jsonProduct.region, type: 'single_line_text_field' },
      { namespace: 'roam', key: 'data_bytes', value: jsonProduct.dataBytes.toString(), type: 'number_integer' },
      { namespace: 'roam', key: 'data_display', value: dataDisplay, type: 'single_line_text_field' },
      { namespace: 'roam', key: 'duration_amount', value: jsonProduct.duration.amount.toString(), type: 'number_integer' },
      { namespace: 'roam', key: 'duration_unit', value: jsonProduct.duration.unit, type: 'single_line_text_field' },
      { namespace: 'roam', key: 'duration_display', value: durationDisplay, type: 'single_line_text_field' },
      { namespace: 'roam', key: 'network_coverage', value: JSON.stringify(jsonProduct.locationNetworkList), type: 'json' }
    ];
  };

  const generateTagsFromJson = (jsonProduct: JsonProduct): string[] => {
    const tags: string[] = [];
    
    // Extract region codes
    const regionCodes = jsonProduct.region.split(',').map(c => c.trim());
    const isSingleRegion = regionCodes.length === 1;
    const isMultiRegion = regionCodes.length > 1 || jsonProduct.locationNetworkList.length > 1;
    
    // 1. Region classification tag
    // 1. Region type (single vs multi-region)
    if (regionCodes.length === 1) {
      tags.push('Single Region');
    } else {
      tags.push('Multi Region');
    }
    
    // 2. Primary country/region name
    if (regionCodes.length === 1) {
      const countryName = jsonProduct.locationNetworkList[0]?.locationName || regionCodes[0];
      tags.push(countryName); // e.g., "Afghanistan", "Canada"
    } else {
      // For multi-region, add the continent/region name
      if (jsonProduct.name.includes('Global')) {
        tags.push('Global');
      } else if (jsonProduct.name.includes('Africa')) {
        tags.push('Africa');
      } else if (jsonProduct.name.includes('Asia')) {
        tags.push('Asia');
      } else if (jsonProduct.name.includes('Europe')) {
        tags.push('Europe');
      } else if (jsonProduct.name.includes('North America')) {
        tags.push('North America');
      } else if (jsonProduct.name.includes('South America')) {
        tags.push('South America');
      }
    }
    
    // 3. All covered countries (for multi-region products)
    if (regionCodes.length > 1) {
      jsonProduct.locationNetworkList.forEach(loc => {
        tags.push(loc.locationName); // e.g., "Egypt", "Kenya", "South Africa"
      });
    }
    
    // 4. Data size
    const dataGB = (jsonProduct.dataBytes / 1073741824).toFixed(0);
    const dataMB = (jsonProduct.dataBytes / 1048576).toFixed(0);
    if (jsonProduct.dataBytes >= 1073741824) {
      tags.push(`${dataGB}GB`); // e.g., "1GB", "3GB", "5GB"
    } else {
      tags.push(`${dataMB}MB`); // e.g., "500MB"
    }
    
    // 5. Duration
    const durationAmount = jsonProduct.duration.amount;
    const durationUnit = jsonProduct.duration.unit === 'DAY' ? 'Days' : 'Months';
    tags.push(`${durationAmount} ${durationUnit}`); // e.g., "7 Days", "30 Days"
    
    // 6. Product category (single essential tag)
    tags.push('eSIM');
    
    return tags;
  };

  const updateProductMetafields = async (product: ProductUpdate, definitionMap?: Record<string, string>) => {
    if (!product.matchedJson) {
      throw new Error('No JSON data matched for this product');
    }

    const metafields = generateMetafieldsFromJson(product.matchedJson);
    const tags = generateTagsFromJson(product.matchedJson);

    const { data, error } = await supabase.functions.invoke('shopify-update-metafields', {
      body: { productId: product.id, metafields, tags, definitionMap }
    });

    if (error) throw error;
    if (data?.error) throw new Error(data.error);

    return data;
  };

  const runDiagnostics = async () => {
    setIsRunningDiagnostics(true);
    try {
      toast.info('Running diagnostics...');

      // Fetch from Admin API
      const { data: adminData, error: adminError } = await supabase.functions.invoke('shopify-diagnose-metafields');
      if (adminError) throw adminError;

      // Fetch from Storefront API
      const storefrontData = await storefrontApiRequest(PRODUCTS_QUERY, { first: 3 });
      if (!storefrontData) throw new Error('Failed to fetch from Storefront API');

      const storefrontProducts = storefrontData.data.products.edges;

      // Compare results
      const results: DiagnosticResult[] = adminData.products.map((adminProduct: any) => {
        const storefrontProduct = storefrontProducts.find((sp: any) => sp.node.handle === adminProduct.handle);
        
        const adminMetafieldCount = adminProduct.metafieldCount;
        
        // Expected: 8 metafields in 'roam' namespace
        const expectedMetafields = [
          'roamCode',        // product_code
          'regionCodes',     // region_codes
          'dataBytes',       // data_bytes
          'dataDisplay',     // data_display
          'durationAmount',  // duration_amount
          'durationUnit',    // duration_unit
          'durationDisplay', // duration_display
          'networkCoverage'  // network_coverage
        ];

        const storefrontMetafieldCount = storefrontProduct 
          ? expectedMetafields.filter(key => storefrontProduct.node[key]?.value).length 
          : 0;

        let status: DiagnosticResult['status'];
        let issueDescription: string;

        const EXPECTED_METAFIELD_COUNT = 8;
        if (adminMetafieldCount === EXPECTED_METAFIELD_COUNT && storefrontMetafieldCount === EXPECTED_METAFIELD_COUNT) {
          status = 'perfect';
          issueDescription = '✅ All metafields visible';
        } else if (adminMetafieldCount > 0 && storefrontMetafieldCount === 0) {
          status = 'not_linked';
          issueDescription = '⚠️ Metafields exist but not linked to definitions';
        } else {
          status = 'missing_admin';
          issueDescription = '❌ Metafields not set in Admin';
        }

        return {
          productId: adminProduct.productId,
          productTitle: adminProduct.productTitle,
          handle: adminProduct.handle,
          adminMetafields: adminMetafieldCount,
          storefrontMetafields: storefrontMetafieldCount,
          status,
          issueDescription,
        };
      });

      setDiagnosticResults(results);

      const perfectCount = results.filter(r => r.status === 'perfect').length;
      const notLinkedCount = results.filter(r => r.status === 'not_linked').length;

      if (perfectCount === results.length) {
        toast.success('All products are perfect! 🎉');
      } else if (notLinkedCount > 0) {
        toast.warning(`Found ${notLinkedCount} products with metafield linking issues`, {
          description: 'Click "Auto-Fix" to resolve'
        });
      } else {
        toast.error('Found issues with metafield setup');
      }
    } catch (error) {
      toast.error('Diagnostics failed', {
        description: error instanceof Error ? error.message : 'Unknown error'
      });
      console.error(error);
    } finally {
      setIsRunningDiagnostics(false);
    }
  };

  const autoFix = async () => {
    setIsFixing(true);
    setFixProgress({ phase: 1, current: 0, total: products.length });

    try {
      const productsToFix = products.filter(p => p.matchedJson);

      if (productsToFix.length === 0) {
        toast.error('No products to fix', {
          description: 'Load products first'
        });
        return;
      }

      toast.info(`Re-linking metafields for ${productsToFix.length} products...`);

      let successCount = 0;
      let failCount = 0;

      // Re-save each product's metafields
      // Edge function will automatically fetch definitions and link them
      for (let i = 0; i < productsToFix.length; i++) {
        const product = productsToFix[i];
        
        try {
          // No need to pass definitionMap - edge function handles it internally
          await updateProductMetafields(product);
          successCount++;
          console.log(`✓ Fixed ${product.title}`);
        } catch (error) {
          console.error(`❌ Failed to fix ${product.title}:`, error);
          failCount++;
        }
        
        setFixProgress({ phase: 1, current: i + 1, total: productsToFix.length });
        
        // Small delay to avoid rate limits
        await new Promise(resolve => setTimeout(resolve, 500));
      }

      if (successCount > 0) {
        toast.success(`✓ Successfully fixed ${successCount} products`, {
          description: failCount > 0 ? `${failCount} products failed` : 'All metafields are now linked'
        });
      }

      // Auto-run diagnostics to verify
      console.log('Running diagnostics to verify fix...');
      await new Promise(resolve => setTimeout(resolve, 1000));
      await runDiagnostics();

    } catch (error) {
      toast.error('Auto-fix failed', {
        description: error instanceof Error ? error.message : 'Unknown error'
      });
      console.error(error);
    } finally {
      setIsFixing(false);
      setFixProgress({ phase: 0, current: 0, total: 0 });
    }
  };

  const loadDefinitions = async () => {
    setIsLoadingDefinitions(true);
    try {
      const { data, error } = await supabase.functions.invoke('shopify-list-metafield-definitions');
      if (error) throw error;

      setDefinitions(data.definitions);
      toast.success(`Loaded ${data.count} metafield definitions`);
    } catch (error) {
      toast.error('Failed to load definitions');
      console.error(error);
    } finally {
      setIsLoadingDefinitions(false);
    }
  };

  const uploadProductImages = async () => {
    setIsUploadingImages(true);
    setImageProgress(0);
    
    try {
      const productsToUpload = products.filter(p => p.matchedJson && p.status === 'success');
      
      if (productsToUpload.length === 0) {
        toast.error('No products to upload images for', {
          description: 'Please load products and update metafields first'
        });
        return;
      }

      toast.info(`Starting image upload for ${productsToUpload.length} products...`);
      
      let successCount = 0;
      let errorCount = 0;
      
      for (let i = 0; i < productsToUpload.length; i++) {
        const product = productsToUpload[i];
        const jsonProduct = product.matchedJson!;
        
        // Generate appropriate image URL using our smart function
        const imageUrl = generateProductImageUrl(jsonProduct);
        
        try {
          const { data, error } = await supabase.functions.invoke('shopify-upload-product-image', {
            body: { 
              productId: product.id, 
              imageUrl,
              altText: product.title 
            }
          });
          
          if (error) throw error;
          
          if (data.success) {
            console.log(`✓ Uploaded image for ${product.title} (${imageUrl})`);
            successCount++;
          } else {
            throw new Error(data.error || 'Upload failed');
          }
        } catch (error) {
          console.error(`❌ Failed to upload image for ${product.title}:`, error);
          errorCount++;
        }
        
        setImageProgress(((i + 1) / productsToUpload.length) * 100);
        
        // Rate limiting: 500ms delay between uploads
        if (i < productsToUpload.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 500));
        }
      }
      
      toast.success(`Image Upload Complete!`, {
        description: `✓ ${successCount} uploaded, ❌ ${errorCount} failed`
      });
      
    } catch (error) {
      console.error('Error uploading images:', error);
      toast.error('Failed to upload images', {
        description: error instanceof Error ? error.message : 'Unknown error'
      });
    } finally {
      setIsUploadingImages(false);
      setImageProgress(0);
    }
  };

  const loadUnfulfilledOrders = async () => {
    setIsLoadingUnfulfilled(true);
    try {
      toast.info('Loading unfulfilled orders...');
      
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .eq('status', 'completed')
        .or('fulfillment_status.is.null,fulfillment_status.neq.fulfilled')
        .order('created_at', { ascending: false });

      if (error) throw error;

      setUnfulfilledOrders(data || []);
      toast.success(`Found ${data?.length || 0} unfulfilled orders`);
    } catch (error) {
      toast.error('Failed to load unfulfilled orders', {
        description: error instanceof Error ? error.message : 'Unknown error'
      });
      console.error(error);
    } finally {
      setIsLoadingUnfulfilled(false);
    }
  };

  const repairOrderFulfillment = async (orderId: string) => {
    setIsRepairingOrder(orderId);
    try {
      toast.info('Repairing order fulfillment...');
      
      const { data, error } = await supabase.functions.invoke('repair-shopify-fulfillment', {
        body: { orderId }
      });

      if (error) throw error;

      if (data.success) {
        toast.success('Order fulfillment repaired successfully!', {
          description: 'Shopify order note updated and order fulfilled'
        });
        // Refresh the list
        await loadUnfulfilledOrders();
      } else {
        throw new Error(data.error || 'Repair failed');
      }
    } catch (error) {
      toast.error('Failed to repair order', {
        description: error instanceof Error ? error.message : 'Unknown error'
      });
      console.error(error);
    } finally {
      setIsRepairingOrder(null);
    }
  };

  const createOrderMetafieldDefinitions = async () => {
    setIsCreatingOrderMetafields(true);
    try {
      toast.info('Creating order metafield definitions...');
      
      const { data, error } = await supabase.functions.invoke('shopify-create-order-metafield-definitions');

      if (error) throw error;

      if (data.success) {
        const { summary } = data;
        toast.success('Order Metafield Definitions Created!', {
          description: `Created ${summary.created} new, ${summary.already_exists} already existed`
        });
        setOrderMetafieldsCreated(true);
      } else {
        throw new Error(data.error || 'Failed to create definitions');
      }
    } catch (error) {
      toast.error('Failed to create order metafield definitions', {
        description: error instanceof Error ? error.message : 'Unknown error'
      });
      console.error(error);
    } finally {
      setIsCreatingOrderMetafields(false);
    }
  };

  const createCollectionMetafieldDefinitions = async () => {
    setIsCreatingCollectionMetafields(true);
    try {
      toast.info('Creating collection metafield definitions...');
      
      const { data, error } = await supabase.functions.invoke('shopify-create-collection-metafield-definitions');

      if (error) throw error;

      if (data.success) {
        const created = data.results.filter((r: any) => r.status === 'created').length;
        const existing = data.results.filter((r: any) => r.status === 'already_exists').length;
        
        toast.success('Collection Metafield Definitions Created!', {
          description: `Created ${created} new, ${existing} already existed`
        });
        setCollectionMetafieldsCreated(true);
      } else {
        throw new Error(data.error || 'Failed to create definitions');
      }
    } catch (error) {
      toast.error('Failed to create collection metafield definitions', {
        description: error instanceof Error ? error.message : 'Unknown error'
      });
      console.error(error);
    } finally {
      setIsCreatingCollectionMetafields(false);
    }
  };

  // Helper: Compare metafields for changes
  const hasMetafieldChanges = (
    existingMetafields: Array<{key: string, value: string}>,
    expectedMetafields: Array<{key: string, value: string}>
  ): boolean => {
    if (existingMetafields.length !== expectedMetafields.length) return true;
    
    const existingMap = new Map(existingMetafields.map(m => [m.key, m.value]));
    
    for (const expected of expectedMetafields) {
      const existingValue = existingMap.get(expected.key);
      if (existingValue !== expected.value) return true;
    }
    
    return false;
  };

  // Helper: Check if price changed
  const hasPriceChange = (currentPrice: string, newRetailPrice: number): boolean => {
    const current = parseFloat(currentPrice);
    const expected = newRetailPrice / 100;
    return Math.abs(current - expected) > 0.01;
  };

  // Helper: Check if images need upload
  const needsImageUpload = (hasImages: boolean): boolean => {
    return !hasImages;
  };

  // Batch create products in parallel
  const batchCreateProducts = async (productsToCreate: JsonProduct[]) => {
    const BATCH_SIZE = 10;
    const results: ProductUpdate[] = [];
    const startTime = Date.now();
    
    for (let i = 0; i < productsToCreate.length; i += BATCH_SIZE) {
      const batch = productsToCreate.slice(i, i + BATCH_SIZE);
      
      const batchProducts = batch.map(jp => ({
        title: jp.name,
        sku: jp.code,
        price: (jp.retailPrice / 100).toFixed(2),
        metafields: generateMetafieldsFromJson(jp),
        tags: generateTagsFromJson(jp)
      }));
      
      try {
        const { data, error } = await supabase.functions.invoke('shopify-batch-create-products', {
          body: { products: batchProducts }
        });
        
        if (error) throw error;
        
        data.results.forEach((result: any, idx: number) => {
          const jsonProduct = batch[idx];
          if (result.success) {
            results.push({
              id: result.productId,
              title: jsonProduct.name,
              sku: jsonProduct.code,
              status: 'created',
              matchedJson: jsonProduct,
              isNewProduct: true,
              needsImageUpload: true
            });
          } else {
            results.push({
              id: `error-${i + idx}`,
              title: jsonProduct.name,
              sku: jsonProduct.code,
              status: 'error',
              error: result.error || 'Creation failed',
              matchedJson: jsonProduct
            });
          }
        });
      } catch (error) {
        console.error('Batch create failed:', error);
        batch.forEach((jp, idx) => {
          results.push({
            id: `error-${i + idx}`,
            title: jp.name,
            sku: jp.code,
            status: 'error',
            error: error instanceof Error ? error.message : 'Batch failed',
            matchedJson: jp
          });
        });
      }
      
      const elapsed = (Date.now() - startTime) / 1000;
      const rate = (i + batch.length) / elapsed;
      const remaining = productsToCreate.length - (i + batch.length);
      const eta = remaining / rate;
      
      setSyncProgress({ 
        phase: 3, 
        phaseName: 'Creating Products (Batch)', 
        current: i + batch.length, 
        total: productsToCreate.length,
        itemsPerSecond: rate,
        estimatedTimeRemaining: eta
      });
      
      if (i + BATCH_SIZE < productsToCreate.length) {
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    }
    
    return results;
  };

  // Batch update metafields in parallel
  const batchUpdateMetafields = async (productsToUpdate: ProductUpdate[]) => {
    const BATCH_SIZE = 5;
    const startTime = Date.now();
    let successCount = 0;
    
    for (let i = 0; i < productsToUpdate.length; i += BATCH_SIZE) {
      const batch = productsToUpdate.slice(i, i + BATCH_SIZE);
      
      const batchPromises = batch.map(async (product, batchIdx) => {
        try {
          await updateProductMetafields(product);
          productsToUpdate[i + batchIdx].status = 'updated';
          successCount++;
          return true;
        } catch (error) {
          console.error(`Failed to update ${product.title}:`, error);
          productsToUpdate[i + batchIdx].status = 'error';
          productsToUpdate[i + batchIdx].error = error instanceof Error ? error.message : 'Update failed';
          return false;
        }
      });
      
      await Promise.allSettled(batchPromises);
      
      const elapsed = (Date.now() - startTime) / 1000;
      const rate = (i + batch.length) / elapsed;
      const remaining = productsToUpdate.length - (i + batch.length);
      const eta = remaining / rate;
      
      setSyncProgress({ 
        phase: 4, 
        phaseName: 'Updating Products (Batch)', 
        current: i + batch.length, 
        total: productsToUpdate.length,
        itemsPerSecond: rate,
        estimatedTimeRemaining: eta
      });
      
      if (i + BATCH_SIZE < productsToUpdate.length) {
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    }
    
    return successCount;
  };

  // Batch upload images in parallel
  const batchUploadImages = async (productsToUpload: ProductUpdate[]) => {
    const BATCH_SIZE = 10;
    const startTime = Date.now();
    const uploadResults = new Map<string, boolean>();
    
    console.log(`📸 Starting image upload for ${productsToUpload.length} products`);
    
    for (let i = 0; i < productsToUpload.length; i += BATCH_SIZE) {
      const batch = productsToUpload.slice(i, i + BATCH_SIZE);
      
      const batchPromises = batch.map(async (product) => {
        try {
          const imageUrl = generateProductImageUrl(product.matchedJson!);
          console.log(`📸 Uploading image for ${product.title}: ${imageUrl}`);
          
          const { data, error } = await supabase.functions.invoke('shopify-upload-product-image', {
            body: {
              productId: product.id,
              imageUrl,
              altText: product.title
            }
          });
          
          if (error) {
            console.error(`❌ Error uploading image for ${product.title}:`, error);
            throw error;
          }
          if (!data.success) {
            console.error(`❌ Upload failed for ${product.title}:`, data.error);
            throw new Error(data.error);
          }
          
          console.log(`✅ Successfully uploaded image for ${product.title}`);
          uploadResults.set(product.sku, true);
          return true;
        } catch (error) {
          console.error(`❌ Failed to upload image for ${product.title}:`, error);
          uploadResults.set(product.sku, false);
          return false;
        }
      });
      
      await Promise.allSettled(batchPromises);
      
      const elapsed = (Date.now() - startTime) / 1000;
      const rate = (i + batch.length) / elapsed;
      const remaining = productsToUpload.length - (i + batch.length);
      const eta = remaining / rate;
      
      setSyncProgress({ 
        phase: 5, 
        phaseName: 'Uploading Images (Batch)', 
        current: i + batch.length, 
        total: productsToUpload.length,
        itemsPerSecond: rate,
        estimatedTimeRemaining: eta
      });
      
      if (i + BATCH_SIZE < productsToUpload.length) {
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    }
    
    const successCount = Array.from(uploadResults.values()).filter(v => v).length;
    console.log(`📸 Image upload complete: ${successCount} success, ${uploadResults.size - successCount} failed`);
    
    return uploadResults;
  };

  const publishAllProducts = async () => {
    setIsPublishing(true);
    try {
      toast.info('📢 Publishing all products to Online Store...', {
        description: 'This may take a few minutes for large catalogs'
      });
      
      console.log('🚀 Starting bulk product publishing...');
      const { data, error } = await supabase.functions.invoke('shopify-publish-all-products');
      
      if (error) {
        console.error('❌ Publishing error:', error);
        throw error;
      }
      
      if (!data.success) {
        throw new Error(data.error || 'Publishing failed');
      }
      
      console.log(`✅ Publishing complete: ${data.published}/${data.total} products`);
      
      toast.success(`Published ${data.published}/${data.total} products! 🎉`, {
        description: `Publications: ${data.publicationNames.join(', ')}`
      });
      
      if (data.failed > 0) {
        toast.warning(`${data.failed} products failed to publish`, {
          description: 'Check console logs for details'
        });
        console.log('❌ Failed products:', data.failures);
      }
      
    } catch (error) {
      console.error('❌ Publishing failed:', error);
      toast.error('Publishing failed', {
        description: error instanceof Error ? error.message : 'Unknown error'
      });
    } finally {
      setIsPublishing(false);
    }
  };

  // ============ NEW 2-STEP SYNC IMPLEMENTATION ============
  
  // Pause check helper
  const checkPause = async () => {
    if (pauseRequested) {
      console.log('⏸️ Pause requested - waiting for resume...');
      setIsPaused(true);
      setPauseRequested(false);
      
      while (isPaused) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      
      console.log('▶️ Resuming sync...');
    }
  };

  const resumeSync = () => {
    if (!resumeData) {
      toast.error('No resume data available');
      return;
    }
    console.log('▶️ Resuming sync...');
    setIsPaused(false);
  };

  // STEP 1: Load & Analyze
  const loadAndAnalyze = async () => {
    try {
      setSyncStep('loading');
      setIsSyncing(true);
      const syncStartTime = Date.now();
      
      // Phase 1: Load Roam Products in Batches
      console.log('🚀 Phase 1: Loading Roam products in batches...');
      setSyncProgress({ phase: 1, phaseName: 'Loading Roam Products', current: 0, total: 100, itemsPerSecond: 0, estimatedTimeRemaining: 0 });
      
      const allRoamProducts: JsonProduct[] = [];
      let currentRoamPage = 1;
      const perPage = 50;
      let hasMore = true;
      
      while (hasMore) {
        const { data: roamData, error: roamError } = await supabase.functions.invoke('roam-list-products', {
          body: { page: currentRoamPage, perPage }
        });
        
        if (roamError) throw roamError;
        if (!roamData.success) throw new Error('Failed to load Roam products');
        
        const batch = roamData.data.products;
        allRoamProducts.push(...batch);
        
        console.log(`✓ Loaded Roam batch ${currentRoamPage}: ${batch.length} products (total: ${allRoamProducts.length})`);
        
        setSyncProgress({ 
          phase: 1, 
          phaseName: 'Loading Roam Products', 
          current: allRoamProducts.length, 
          total: roamData.data.total || allRoamProducts.length,
          itemsPerSecond: allRoamProducts.length / ((Date.now() - syncStartTime) / 1000),
          estimatedTimeRemaining: 0
        });
        
        hasMore = batch.length === perPage;
        currentRoamPage++;
        
        if (hasMore) await new Promise(resolve => setTimeout(resolve, 300));
      }
      
      console.log(`✅ Loaded ${allRoamProducts.length} total Roam products`);
      
      // Phase 2: Load Shopify Products in Batches
      console.log('🚀 Phase 2: Loading Shopify products in batches...');
      setSyncProgress({ phase: 2, phaseName: 'Loading Shopify Products', current: 0, total: 100, itemsPerSecond: 0, estimatedTimeRemaining: 0 });
      
      const existingProducts = new Map<string, any>();
      const existingProductsByMetafield = new Map<string, any>();
      const existingProductsByTitle = new Map<string, any>();
      
      let cursor: string | null = null;
      let shopifyBatchNum = 0;
      let totalShopifyLoaded = 0;
      
      do {
        const { data: shopifyData, error: shopifyError } = await supabase.functions.invoke('shopify-list-products', {
          body: { 
            limit: 50,
            cursor: cursor 
          }
        });
        
        if (shopifyError) throw shopifyError;
        
        shopifyBatchNum++;
        const batchProducts = shopifyData.products || [];
        totalShopifyLoaded += batchProducts.length;
        
        batchProducts.forEach((p: any) => {
          const variant = p.node.variants?.edges?.[0]?.node;
          const sku = variant?.sku || '';
          
          const productCodeMetafield = p.node.metafields?.edges?.find(
            (m: any) => m.node.namespace === 'roam' && m.node.key === 'product_code'
          );
          const productCode = productCodeMetafield?.node.value;
          
          const productData = {
            id: p.node.id.replace('gid://shopify/Product/', ''),
            title: p.node.title,
            sku,
            productCode,
            price: variant?.price || '0',
            requiresShipping: variant?.inventoryItem?.requiresShipping,
            variantId: variant?.id,
            metafields: p.node.metafields?.edges?.map((m: any) => ({
              key: m.node.key,
              value: m.node.value
            })) || [],
            hasImages: p.node.images?.edges?.length > 0
          };
          
          if (sku) existingProducts.set(sku, productData);
          if (productCode) existingProductsByMetafield.set(productCode, productData);
          existingProductsByTitle.set(p.node.title, productData);
        });
        
        console.log(`✓ Loaded Shopify batch ${shopifyBatchNum}: ${batchProducts.length} products (total: ${totalShopifyLoaded})`);
        
        setSyncProgress({ 
          phase: 2, 
          phaseName: 'Loading Shopify Products', 
          current: totalShopifyLoaded, 
          total: shopifyData.total || totalShopifyLoaded,
          itemsPerSecond: totalShopifyLoaded / ((Date.now() - syncStartTime) / 1000),
          estimatedTimeRemaining: 0
        });
        
        cursor = shopifyData.pageInfo?.endCursor || null;
        
        if (cursor) await new Promise(resolve => setTimeout(resolve, 300));
        
      } while (cursor);
      
      console.log(`✅ Loaded ${totalShopifyLoaded} total Shopify products`);
      
      // Phase 3: Deep Analysis
      console.log('📊 Phase 3: Analyzing changes...');
      setSyncStep('analyzing');
      setSyncProgress({ phase: 3, phaseName: 'Analyzing Changes', current: 0, total: allRoamProducts.length, itemsPerSecond: 0, estimatedTimeRemaining: 0 });
      
      const analysisProducts: ProductAnalysis[] = [];
      let createCount = 0;
      let updateCount = 0;
      let unchangedCount = 0;
      let priceChangeCount = 0;
      let metafieldChangeCount = 0;
      let imageUploadCount = 0;
      let variantFixCount = 0;
      
      allRoamProducts.forEach((roamProduct, idx) => {
        let existing = existingProducts.get(roamProduct.code);
        if (!existing) existing = existingProductsByMetafield.get(roamProduct.code);
        if (!existing) existing = existingProductsByTitle.get(roamProduct.name);
        
        if (!existing) {
          analysisProducts.push({
            id: `create_${roamProduct.code}`,
            title: roamProduct.name,
            sku: roamProduct.code,
            action: 'create',
            priority: 'high',
            roamProduct,
            changes: {
              price: {
                current: '0',
                new: (roamProduct.retailPrice / 100).toFixed(2),
                difference: roamProduct.retailPrice / 100
              },
              images: {
                currentCount: 0,
                needsUpload: true
              }
            },
            needsImageUpload: true,
            needsVariantFix: false
          });
          createCount++;
          imageUploadCount++;
        } else {
          const expectedPrice = (roamProduct.retailPrice / 100).toFixed(2);
          const priceChanged = existing.price !== expectedPrice;
          
          const expectedMetafields = generateMetafieldsFromJson(roamProduct).map(m => ({
            key: m.key,
            value: m.value
          }));
          
          const changedMetafields: Array<{key: string; currentValue: string | null; newValue: string; changeType: 'added' | 'updated'}> = [];
          
          expectedMetafields.forEach(expected => {
            const current = existing.metafields.find((m: any) => m.key === expected.key);
            if (!current) {
              changedMetafields.push({
                key: expected.key,
                currentValue: null,
                newValue: expected.value,
                changeType: 'added'
              });
            } else if (current.value !== expected.value) {
              changedMetafields.push({
                key: expected.key,
                currentValue: current.value,
                newValue: expected.value,
                changeType: 'updated'
              });
            }
          });
          
          const metafieldsChanged = changedMetafields.length > 0;
          const needsImages = !existing.hasImages;
          const variantIssues = existing.requiresShipping === true;
          
          const hasAnyChanges = priceChanged || metafieldsChanged || needsImages || variantIssues;
          
          analysisProducts.push({
            id: existing.id,
            title: existing.title,
            sku: roamProduct.code,
            action: hasAnyChanges ? 'update' : 'unchanged',
            priority: priceChanged ? 'medium' : hasAnyChanges ? 'low' : 'low',
            roamProduct,
            shopifyProduct: existing,
            changes: {
              price: priceChanged ? {
                current: existing.price,
                new: expectedPrice,
                difference: parseFloat(expectedPrice) - parseFloat(existing.price)
              } : undefined,
              metafields: changedMetafields.length > 0 ? changedMetafields : undefined,
              images: needsImages ? {
                currentCount: 0,
                needsUpload: true
              } : undefined,
              variant: variantIssues ? {
                requiresShipping: true,
                needsFix: true
              } : undefined
            },
            needsImageUpload: needsImages,
            needsVariantFix: variantIssues,
            variantId: existing.variantId
          });
          
          if (hasAnyChanges) {
            updateCount++;
            if (priceChanged) priceChangeCount++;
            if (metafieldsChanged) metafieldChangeCount++;
            if (needsImages) imageUploadCount++;
            if (variantIssues) variantFixCount++;
          } else {
            unchangedCount++;
          }
        }
        
        if (idx % 100 === 0) {
          setSyncProgress({ 
            phase: 3, 
            phaseName: 'Analyzing Changes', 
            current: idx, 
            total: allRoamProducts.length,
            itemsPerSecond: idx / ((Date.now() - syncStartTime) / 1000),
            estimatedTimeRemaining: 0
          });
        }
      });
      
      console.log(`✅ Analysis complete`);
      
      setAnalysisResults({
        total: analysisProducts.length,
        toCreate: createCount,
        toUpdate: updateCount,
        unchanged: unchangedCount,
        toFixVariants: variantFixCount,
        priceChanges: priceChangeCount,
        metafieldChanges: metafieldChangeCount,
        imageUploadNeeded: imageUploadCount,
        products: analysisProducts,
        loadedRoamProducts: allRoamProducts,
        loadedShopifyData: existingProducts
      });
      
      setSyncStep('ready');
      setIsSyncing(false);
      setSyncProgress({ phase: 0, phaseName: '', current: 0, total: 0, itemsPerSecond: 0, estimatedTimeRemaining: 0 });
      
      toast.success('Analysis complete!', {
        description: `${createCount} new, ${updateCount} updates, ${unchangedCount} unchanged`
      });
      
    } catch (error) {
      console.error('❌ Analysis failed:', error);
      toast.error('Analysis failed', { description: error instanceof Error ? error.message : 'Unknown error' });
      setSyncStep('idle');
      setIsSyncing(false);
    }
  };

  // STEP 2: Apply Sync
  const applySync = async () => {
    if (!analysisResults || selectedProducts.size === 0) {
      toast.error('No products selected');
      return;
    }
    
    setSyncStep('syncing');
    setIsSyncing(true);
    const syncStartTime = Date.now();
    
    try {
      // Filter to selected products only
      const selectedProductsList = analysisResults.products.filter(p => 
        selectedProducts.has(p.id)
      );
      
      console.log(`🚀 Starting sync for ${selectedProductsList.length} selected products...`);
      
      // Initialize all selected products with 'pending' status
      selectedProductsList.forEach(p => {
        p.status = 'pending';
        p.errorMessage = undefined;
      });
      setAnalysisResults({...analysisResults, products: [...analysisResults.products]});
      
      // Separate by action type
      const toCreate = selectedProductsList
        .filter(p => p.action === 'create' && p.roamProduct)
        .map(p => p.roamProduct!);
        
      const toUpdate: ProductUpdate[] = selectedProductsList
        .filter(p => p.action === 'update')
        .map(p => ({
          id: p.shopifyProduct?.id || p.id,
          title: p.title,
          sku: p.sku,
          status: 'pending' as 'pending' | 'processing' | 'success' | 'error' | 'created' | 'updated' | 'unchanged' | 'fixed',
          matchedJson: p.roamProduct,
          hasChanges: true,
          needsImageUpload: p.needsImageUpload,
          needsVariantFix: p.needsVariantFix,
          variantId: p.variantId || p.shopifyProduct?.variantId
        }));
      
      const toFixVariants = selectedProductsList.filter(p => p.needsVariantFix);
      const toUploadImages = selectedProductsList.filter(p => p.needsImageUpload);
      
      console.log(`📊 Sync breakdown: Create=${toCreate.length}, Update=${toUpdate.length}, Variants=${toFixVariants.length}, Images=${toUploadImages.length}`);
      
      const BATCH_SIZE = 50;
      let allResults: ProductUpdate[] = [];
      
      // Phase 1: Batch create products
      if (toCreate.length > 0) {
        console.log(`🚀 Phase 1: Creating ${toCreate.length} products in batches of ${BATCH_SIZE}...`);
        toast.info(`Creating ${toCreate.length} new products...`);
        setSyncProgress({ phase: 1, phaseName: 'Creating Products', current: 0, total: toCreate.length, itemsPerSecond: 0, estimatedTimeRemaining: 0 });
        
        for (let i = 0; i < toCreate.length; i += BATCH_SIZE) {
          await checkPause();
          
          const batch = toCreate.slice(i, i + BATCH_SIZE);
          
          // Update status to 'syncing' for current batch
          batch.forEach(roamProduct => {
            const product = selectedProductsList.find(p => p.sku === roamProduct.code);
            if (product) product.status = 'syncing';
          });
          setAnalysisResults({...analysisResults, products: [...analysisResults.products]});
          
          const results = await batchCreateProducts(batch);
          
          // Update status AND store real Shopify product IDs
          results.forEach(result => {
            const product = selectedProductsList.find(p => p.sku === result.sku);
            if (product) {
              if (result.status === 'created') {
                product.status = 'completed';
                // CRITICAL: Store the real Shopify product ID for image uploads
                product.shopifyProduct = {
                  id: result.id, // Real Shopify product ID from creation
                  title: result.title,
                  sku: result.sku
                };
              } else if (result.status === 'error') {
                product.status = 'failed';
                product.errorMessage = result.error;
              }
            }
          });
          setAnalysisResults({...analysisResults, products: [...analysisResults.products]});
          
          allResults.push(...results);
        }
      }
      
      // Phase 2: Batch update metafields
      if (toUpdate.length > 0) {
        console.log(`🚀 Phase 2: Updating ${toUpdate.length} products in batches of ${BATCH_SIZE}...`);
        toast.info(`Updating ${toUpdate.length} products...`);
        setSyncProgress({ phase: 2, phaseName: 'Updating Products', current: 0, total: toUpdate.length, itemsPerSecond: 0, estimatedTimeRemaining: 0 });
        
        for (let i = 0; i < toUpdate.length; i += BATCH_SIZE) {
          await checkPause();
          
          const batch = toUpdate.slice(i, i + BATCH_SIZE);
          
          // Update status to 'syncing' for current batch
          batch.forEach(productUpdate => {
            const product = selectedProductsList.find(p => p.sku === productUpdate.sku);
            if (product) product.status = 'syncing';
          });
          setAnalysisResults({...analysisResults, products: [...analysisResults.products]});
          
          await batchUpdateMetafields(batch);
          
          // Update status based on results
          batch.forEach(productUpdate => {
            const product = selectedProductsList.find(p => p.sku === productUpdate.sku);
            if (product) {
              if (productUpdate.status === 'updated' || productUpdate.status === 'success') {
                product.status = 'completed';
              } else if (productUpdate.status === 'error') {
                product.status = 'failed';
                product.errorMessage = productUpdate.error || 'Update failed';
              }
            }
          });
          setAnalysisResults({...analysisResults, products: [...analysisResults.products]});
          
          allResults.push(...batch);
        }
      }
      
      // Phase 3: Fix variants
      if (toFixVariants.length > 0) {
        console.log(`🔧 Phase 3: Fixing ${toFixVariants.length} variants...`);
        toast.info(`Fixing ${toFixVariants.length} variant settings...`);
        setSyncProgress({ phase: 3, phaseName: 'Fixing Variants', current: 0, total: toFixVariants.length, itemsPerSecond: 0, estimatedTimeRemaining: 0 });
        
        const variantsToFix = toFixVariants.map(p => ({
          variantId: p.variantId || p.shopifyProduct?.variantId,
          productId: `gid://shopify/Product/${p.shopifyProduct?.id || p.id}`,
          sku: p.sku
        }));
        
        try {
          const { data, error } = await supabase.functions.invoke('shopify-fix-variant-settings', {
            body: { variants: variantsToFix }
          });
          
          if (error) throw error;
          
          console.log(`✅ Fixed ${data.summary.fixed}/${data.summary.total} variants`);
        } catch (error) {
          console.error('Failed to fix variants:', error);
        }
      }
      
      // Phase 4: Upload images
      if (toUploadImages.length > 0) {
        console.log(`📸 Phase 4: Uploading images for ${toUploadImages.length} products...`);
        toast.info(`Uploading images for ${toUploadImages.length} products...`);
        setSyncProgress({ phase: 4, phaseName: 'Uploading Images', current: 0, total: toUploadImages.length, itemsPerSecond: 0, estimatedTimeRemaining: 0 });
        
        const productsForImageUpload = toUploadImages.map(p => ({
          id: p.shopifyProduct?.id || p.id,
          title: p.title,
          sku: p.sku,
          status: 'pending' as const,
          matchedJson: p.roamProduct
        }));
        
        await batchUploadImages(productsForImageUpload);
      }
      
      // Complete
      setSyncStep('complete');
      const syncTime = ((Date.now() - syncStartTime) / 1000).toFixed(1);
      const completedCount = selectedProductsList.filter(p => p.status === 'completed').length;
      const failedCount = selectedProductsList.filter(p => p.status === 'failed').length;
      
      toast.success(`Sync Complete in ${syncTime}s! 🎉`, {
        description: `✅ Completed: ${completedCount} | ❌ Failed: ${failedCount}`
      });
      
    } catch (error) {
      console.error('❌ Sync failed:', error);
      toast.error('Sync failed', { description: error instanceof Error ? error.message : 'Unknown error' });
      setSyncStep('idle');
    } finally {
      setIsSyncing(false);
      setSyncProgress({ phase: 0, phaseName: '', current: 0, total: 0, itemsPerSecond: 0, estimatedTimeRemaining: 0 });
    }
  };

  // ============ END NEW 2-STEP SYNC ============

  const fullSync = async (testMode = false, batchOffset?: number, batchSize?: number, autoBatch = false) => {
    // Auto-batching logic: Process all products in batches of 50 automatically
    if (autoBatch) {
      console.log('🔄 Auto-batch mode activated - processing all products in batches of 50...');
      
      // Load total count first
      const { data: roamData, error } = await supabase.functions.invoke('roam-list-products');
      if (error || !roamData.success) {
        toast.error('Failed to load product count for auto-batch');
        return;
      }
      
      const totalProducts = roamData.data.products.length;
      const BATCH_SIZE = 50;
      
      toast.info(`Starting auto-batch sync of ${totalProducts} products...`);
      
      // Loop through all batches
      for (let offset = 0; offset < totalProducts; offset += BATCH_SIZE) {
        const batchNum = Math.floor(offset / BATCH_SIZE) + 1;
        const totalBatches = Math.ceil(totalProducts / BATCH_SIZE);
        
        console.log(`🔄 Auto-batch ${batchNum}/${totalBatches}: Processing ${offset + 1}-${Math.min(offset + BATCH_SIZE, totalProducts)} of ${totalProducts}`);
        toast.info(`Processing batch ${batchNum}/${totalBatches}...`);
        
        // Recursively call fullSync for this batch (without autoBatch to avoid infinite loop)
        await fullSync(false, offset, BATCH_SIZE, false);
        
        // Delay between batches (2 seconds to avoid rate limits)
        if (offset + BATCH_SIZE < totalProducts) {
          console.log('⏳ Waiting 2s before next batch...');
          toast.info(`Batch ${batchNum} complete. Waiting 2s before next batch...`);
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
      }
      
      toast.success(`🎉 Full sync complete! Processed all ${totalProducts} products in ${Math.ceil(totalProducts / BATCH_SIZE)} batches.`);
      return;
    }
    
    setIsSyncing(true);
    const syncStartTime = Date.now();
    setSyncProgress({ phase: 1, phaseName: 'Loading Roam Products', current: 0, total: 5, itemsPerSecond: 0, estimatedTimeRemaining: 0 });
    
    try {
      // Phase 1: Load ALL Roam Products
      console.log(`🚀 ${testMode ? '🧪 TEST MODE: ' : ''}${batchOffset !== undefined ? `📦 BATCH MODE (${batchOffset + 1}-${batchOffset + (batchSize || 50)}): ` : ''}Phase 1: Loading products from Roam API...`);
      const { data: roamData, error: roamError } = await supabase.functions.invoke('roam-list-products');
      
      if (roamError) throw roamError;
      if (!roamData.success) throw new Error(roamData.error || 'Failed to load Roam products');
      
      const allRoamProducts: JsonProduct[] = roamData.data.products;
      
      // Store total count for batch navigation
      if (batchOffset === undefined && !testMode) {
        setTotalProductCount(allRoamProducts.length);
      }
      
      // Select products based on mode
      const productsToProcess = batchOffset !== undefined && batchSize !== undefined
        ? allRoamProducts.slice(batchOffset, batchOffset + batchSize)
        : testMode 
          ? allRoamProducts.slice(0, 10) 
          : allRoamProducts;
      
      console.log(`✅ ${testMode ? '🧪 TEST MODE: ' : ''}Processing ${productsToProcess.length} products from Roam API`);
      setJsonData(productsToProcess);
      
      // Phase 2: Load ALL Shopify Products with metadata
      setSyncProgress({ phase: 2, phaseName: 'Loading Shopify Products', current: 0, total: 5, itemsPerSecond: 0, estimatedTimeRemaining: 0 });
      console.log('🚀 Phase 2: Loading ALL Shopify products with metadata...');
      
      const { data: shopifyData, error: shopifyError } = await supabase.functions.invoke('shopify-list-products', {
        body: { limit: 250 }
      });
      
      if (shopifyError) throw shopifyError;
      
      console.log(`✅ Loaded ${shopifyData.total} products from Shopify`);
      
      // Build map of existing products with full metadata
      const existingProducts = new Map<string, any>(); // Primary: SKU-based
      const existingProductsByMetafield = new Map<string, any>(); // Secondary: product_code metafield
      const existingProductsByTitle = new Map<string, any>(); // Last resort: Title-based
      
      shopifyData.products.forEach((p: any) => {
        const variant = p.node.variants?.edges?.[0]?.node;
        const sku = variant?.sku || '';
        
        // Extract product_code metafield (roam.product_code)
        const productCodeMetafield = p.node.metafields?.edges?.find(
          (m: any) => m.node.namespace === 'roam' && m.node.key === 'product_code'
        );
        const productCode = productCodeMetafield?.node.value;
        
        const productData = {
          id: p.node.id.replace('gid://shopify/Product/', ''),
          title: p.node.title,
          sku,
          productCode, // Store for debugging and cleanup
          price: variant.price || '0',
          requiresShipping: variant.inventoryItem?.requiresShipping,
          taxable: variant.taxable,
          inventoryPolicy: variant.inventoryPolicy,
          variantId: variant.id,
          metafields: p.node.metafields?.edges?.map((m: any) => ({
            key: m.node.key,
            value: m.node.value
          })) || [],
          hasImages: p.node.images?.edges?.length > 0
        };
        
        // Add to SKU map if SKU exists (most reliable)
        if (sku) {
          existingProducts.set(sku, productData);
        }
        
        // Add to metafield map if product_code exists (reliable unique identifier)
        if (productCode) {
          existingProductsByMetafield.set(productCode, productData);
        }
        
        // ALWAYS add to title map as last resort fallback
        existingProductsByTitle.set(p.node.title, productData);
      });
      
      // Phase 2.5: Analyze what actions are needed
      console.log('📊 Analyzing changes (including variant validation)...');
      const toCreate: JsonProduct[] = [];
      const toUpdate: ProductUpdate[] = [];
      const toFixVariants: ProductUpdate[] = [];
      const unchanged: ProductUpdate[] = [];
      const toImageUpload: ProductUpdate[] = [];
      
      productsToProcess.forEach(roamProduct => {
        // Three-tier fallback strategy for duplicate detection
        let existing = existingProducts.get(roamProduct.code); // 1. SKU match (most reliable)
        let matchMethod = 'SKU';
        
        if (!existing) {
          existing = existingProductsByMetafield.get(roamProduct.code); // 2. Metafield match (reliable)
          matchMethod = 'METAFIELD';
        }
        
        if (!existing) {
          existing = existingProductsByTitle.get(roamProduct.name); // 3. Title match (unreliable)
          matchMethod = 'TITLE';
          
          if (existing) {
            console.warn(
              `⚠️ WARNING: Matched "${roamProduct.name}" by TITLE only! ` +
              `This is unreliable. Product ID: ${existing.id}, SKU: ${existing.sku || 'none'}`
            );
          }
        }
        
        if (!existing) {
          console.log(`➕ New product: ${roamProduct.code} - ${roamProduct.name}`);
        } else {
          console.log(`✓ Found existing: ${roamProduct.code} via ${matchMethod} (ID: ${existing.id})`);
        }
        
        if (!existing) {
          // Product doesn't exist - needs creation
          toCreate.push(roamProduct);
        } else {
          // Product exists - check if needs update
          const expectedMetafields = generateMetafieldsFromJson(roamProduct).map(m => ({
            key: m.key,
            value: m.value
          }));
          
          const metafieldsChanged = hasMetafieldChanges(existing.metafields, expectedMetafields);
          const priceChanged = hasPriceChange(existing.price, roamProduct.retailPrice);
          const needsImages = needsImageUpload(existing.hasImages);
          
          // Check variant settings (reading from InventoryItem)
          const variantIssues = existing.requiresShipping === true;
          
          const productUpdate: ProductUpdate = {
            id: existing.id,
            title: existing.title,
            sku: roamProduct.code,
            status: 'pending',
            matchedJson: roamProduct,
            hasChanges: metafieldsChanged || priceChanged,
            needsImageUpload: needsImages,
            needsVariantFix: variantIssues,
            variantId: existing.variantId
          };
          
          if (metafieldsChanged || priceChanged) {
            toUpdate.push(productUpdate);
          } else {
            unchanged.push(productUpdate);
          }
          
          if (variantIssues) {
            toFixVariants.push(productUpdate);
          }
          
          if (needsImages) {
            toImageUpload.push(productUpdate);
          }
        }
      });
      
      setSyncAnalysis({
        toCreate: toCreate.length,
        toUpdate: toUpdate.length,
        toFixVariants: toFixVariants.length,
        unchanged: unchanged.length,
        toImageUpload: toImageUpload.length
      });
      
      console.log(`📊 Analysis Complete:`);
      console.log(`   • To Create: ${toCreate.length}`);
      console.log(`   • To Update: ${toUpdate.length}`);
      console.log(`   • To Fix Variants: ${toFixVariants.length}`);
      console.log(`   • Unchanged: ${unchanged.length}`);
      console.log(`   • Need Images: ${toImageUpload.length}`);
      
      const allProductsForUpdate: ProductUpdate[] = [];
      
      // Phase 3: Batch Create Missing Products
      if (toCreate.length > 0) {
        console.log(`🚀 Phase 3: Creating ${toCreate.length} products in parallel batches...`);
        const createdProducts = await batchCreateProducts(toCreate);
        allProductsForUpdate.push(...createdProducts);
      } else {
        console.log('✓ Phase 3: No products to create');
      }
      
      // Phase 4: Batch Update Changed Products
      if (toUpdate.length > 0) {
        console.log(`🚀 Phase 4: Updating ${toUpdate.length} products in parallel batches...`);
        const updateCount = await batchUpdateMetafields(toUpdate);
        allProductsForUpdate.push(...toUpdate);
        console.log(`✅ Updated ${updateCount} products`);
      } else {
        console.log('✓ Phase 4: No products to update');
      }
      
      // Add unchanged products
      allProductsForUpdate.push(...unchanged.map(p => ({ ...p, status: 'unchanged' as const })));
      
      setProducts(allProductsForUpdate);
      
      // Phase 4.5: Fix Variant Settings for Existing Products
      if (toFixVariants.length > 0) {
        console.log(`🔧 Phase 4.5: Fixing ${toFixVariants.length} variants with incorrect settings...`);
        setSyncProgress({ phase: 4.5, phaseName: 'Fixing Variant Settings', current: 0, total: toFixVariants.length, itemsPerSecond: 0, estimatedTimeRemaining: 0 });
        
        const variantsToFix = toFixVariants.map(p => ({
          variantId: p.variantId,
          productId: `gid://shopify/Product/${p.id}`,
          sku: p.sku
        }));
        
        try {
          const { data, error } = await supabase.functions.invoke('shopify-fix-variant-settings', {
            body: { variants: variantsToFix }
          });
          
          if (error) throw error;
          
          console.log(`✅ Fixed ${data.summary.fixed}/${data.summary.total} variants`);
          
          // ✅ FIX: Update in allProductsForUpdate, not just toFixVariants
          data.results.forEach((result: any) => {
            if (result.success) {
              const productInUpdate = allProductsForUpdate.find(p => p.sku === result.sku);
              if (productInUpdate) {
                productInUpdate.status = 'fixed';
              }
            }
          });
        } catch (error) {
          console.error('Failed to fix variants:', error);
        }
      } else {
        console.log('✓ Phase 4.5: No variants need fixing');
      }
      
      // Phase 5: Batch Upload Images (with enhanced debugging)
      console.log('🔍 === Phase 5 Debug ===');
      console.log('Total products:', allProductsForUpdate.length);
      console.log('By status:', {
        created: allProductsForUpdate.filter(p => p.status === 'created').length,
        updated: allProductsForUpdate.filter(p => p.status === 'updated').length,
        fixed: allProductsForUpdate.filter(p => p.status === 'fixed').length,
        unchanged: allProductsForUpdate.filter(p => p.status === 'unchanged').length,
        error: allProductsForUpdate.filter(p => p.status === 'error').length
      });
      
      // Primary filter
      const productsNeedingImages = allProductsForUpdate.filter(p => 
        p.status !== 'error' && p.needsImageUpload && p.matchedJson
      );
      
      // Fallback: Also collect newly created products
      const newlyCreated = allProductsForUpdate.filter(p => 
        p.status === 'created' && p.matchedJson
      );
      
      // Merge and deduplicate
      const allForImageUpload = [
        ...productsNeedingImages,
        ...newlyCreated.filter(nc => !productsNeedingImages.some(p => p.id === nc.id))
      ];
      
      console.log('Filter results:', {
        needsImageUpload: productsNeedingImages.length,
        newlyCreated: newlyCreated.length,
        final: allForImageUpload.length
      });
      
      if (allForImageUpload.length > 0) {
        console.log(`🚀 Phase 5: Uploading ${allForImageUpload.length} images...`);
        const uploadResults = await batchUploadImages(allForImageUpload);
        
        // ✅ Update product status based on upload results
        uploadResults.forEach((success, sku) => {
          const product = allProductsForUpdate.find(p => p.sku === sku);
          if (product) {
            product.imageUploaded = success;
          }
        });
        
        const successCount = Array.from(uploadResults.values()).filter(v => v).length;
        console.log(`✅ Uploaded ${successCount}/${uploadResults.size} images`);
      } else {
        console.log('⚠️ Phase 5: No images to upload');
      }
      
      // Phase 6: Complete Roam ↔ Shopify Verification
      console.log(`🔍 ${testMode ? '🧪 TEST MODE: ' : ''}Phase 6: Comprehensive Roam ↔ Shopify verification...`);
      setSyncProgress({ phase: 6, phaseName: 'Verifying Sync Completeness', current: 0, total: 1, itemsPerSecond: 0, estimatedTimeRemaining: 0 });
      
      const { data: verifyData, error: verifyError } = await supabase.functions.invoke('shopify-list-products', {
        body: { limit: 250 }
      });
      
      if (verifyError) {
        console.error('❌ Verification failed:', verifyError);
        toast.error('Verification failed', {
          description: 'Could not verify sync completeness'
        });
      } else {
        // Build comprehensive verification map
        const shopifyProducts = new Map();
        verifyData.products.forEach((p: any) => {
          const variant = p.node.variants?.edges?.[0]?.node;
          const sku = variant?.sku || '';
          if (sku) {
            shopifyProducts.set(sku, {
              id: p.node.id.replace('gid://shopify/Product/', ''),
              title: p.node.title,
              sku,
              price: variant.price,
              requiresShipping: variant.inventoryItem?.requiresShipping,
              hasImages: p.node.images?.edges?.length > 0,
              metafields: p.node.metafields?.edges?.map((m: any) => ({
                key: m.node.key,
                value: m.node.value
              })) || []
            });
          }
        });
        
        console.log(`📊 Verification Data:`);
        console.log(`   Roam Products: ${allRoamProducts.length}`);
        console.log(`   Shopify Products: ${shopifyProducts.size}`);
        
        // ✅ CHECK 1: All Roam products exist in Shopify
        const missingInShopify: string[] = [];
        productsToProcess.forEach(roamProduct => {
          if (!shopifyProducts.has(roamProduct.code)) {
            missingInShopify.push(roamProduct.code);
          }
        });
        
        // ✅ CHECK 2: Orphaned Shopify products (not in Roam)
        const orphanedInShopify: string[] = [];
        const roamSkuSet = new Set(productsToProcess.map(p => p.code));
        shopifyProducts.forEach((_, sku) => {
          if (!roamSkuSet.has(sku)) {
            orphanedInShopify.push(sku);
          }
        });
        
        // ✅ CHECK 3: Detailed validation for each product
        const issues: string[] = [];
        
        productsToProcess.forEach(roamProduct => {
          const shopifyProduct = shopifyProducts.get(roamProduct.code);
          
          if (!shopifyProduct) {
            issues.push(`${roamProduct.code}: Missing from Shopify`);
            return;
          }
          
          // Validate SKU
          if (shopifyProduct.sku !== roamProduct.code) {
            issues.push(`${roamProduct.code}: SKU mismatch (got: ${shopifyProduct.sku})`);
          }
          
          // Validate Price
          const expectedPrice = (roamProduct.retailPrice / 100).toFixed(2);
          if (shopifyProduct.price !== expectedPrice) {
            issues.push(`${roamProduct.code}: Price mismatch (expected: ${expectedPrice}, got: ${shopifyProduct.price})`);
          }
          
          // Validate Variant Settings (reading from InventoryItem)
          if (shopifyProduct.requiresShipping === true) {
            issues.push(`${roamProduct.code}: Still marked as physical product (requiresShipping: true)`);
          }
          
          // Validate Images
          if (!shopifyProduct.hasImages) {
            issues.push(`${roamProduct.code}: Missing product image`);
          }
          
          // Validate Metafields (at least basic ones)
          const expectedMetafields = generateMetafieldsFromJson(roamProduct);
          const hasAllMetafields = expectedMetafields.every(expected => 
            shopifyProduct.metafields.some(actual => 
              actual.key === expected.key && actual.value === expected.value
            )
          );
          
          if (!hasAllMetafields) {
            issues.push(`${roamProduct.code}: Metafields incomplete or incorrect`);
          }
        });
        
        // ✅ SUMMARY
        console.log(`\n🔍 === ${testMode ? 'TEST MODE ' : ''}VERIFICATION SUMMARY ===`);
        console.log(`${testMode ? 'Sample Size: 10 products' : `Total Roam Products: ${productsToProcess.length}`}`);
        console.log(`Total Shopify Products: ${shopifyProducts.size}`);
        console.log(`Missing in Shopify: ${missingInShopify.length}`);
        console.log(`Orphaned in Shopify: ${orphanedInShopify.length}`);
        console.log(`Products with Issues: ${issues.length}`);
        
        if (missingInShopify.length > 0) {
          console.error('❌ Missing in Shopify:', missingInShopify);
        }
        
        if (orphanedInShopify.length > 0) {
          console.warn('⚠️ Orphaned in Shopify (not in Roam):', orphanedInShopify);
        }
        
        // Phase 6.5: Handle Orphaned Products (products in Shopify but not in Roam)
        if (orphanedInShopify.length > 0 && autoDraftOrphaned) {
          console.log(`🔧 Phase 6.5: Found ${orphanedInShopify.length} orphaned products (not in Roam)`);
          toast.info(`Found ${orphanedInShopify.length} products no longer in Roam. Setting to draft...`);
          setSyncProgress({ phase: 6.5, phaseName: 'Setting Orphaned Products to Draft', current: 0, total: orphanedInShopify.length, itemsPerSecond: 0, estimatedTimeRemaining: 0 });
          
          // Get product IDs for orphaned SKUs
          const orphanedProductIds: string[] = [];
          shopifyProducts.forEach((product, sku) => {
            if (orphanedInShopify.includes(sku)) {
              // Extract numeric ID from GID format
              const id = product.id;
              orphanedProductIds.push(id);
            }
          });
          
          if (orphanedProductIds.length > 0) {
            // Set to draft using edge function
            const { data, error } = await supabase.functions.invoke('shopify-set-products-draft', {
              body: { productIds: orphanedProductIds }
            });
            
            if (error) {
              console.error('Error setting orphaned products to draft:', error);
              toast.error(`Failed to set orphaned products to draft: ${error.message}`);
            } else if (data && data.success) {
              console.log(`✅ Set ${data.updated} orphaned products to draft status`);
              toast.success(`Set ${data.updated} discontinued products to draft`);
              
              if (data.errors && data.errors.length > 0) {
                console.warn('Some products failed to update:', data.errors);
                toast.warning(`${data.errors.length} products failed to update`);
              }
            }
          }
        } else if (orphanedInShopify.length > 0) {
          console.log(`ℹ️ Found ${orphanedInShopify.length} orphaned products, but auto-draft is disabled`);
          toast.info(`Found ${orphanedInShopify.length} products no longer in Roam (skipped - auto-draft disabled)`);
        }
        
        if (issues.length > 0) {
          console.error('❌ Product Issues Found:', issues);
          toast.error('Sync completed with issues', {
            description: `${issues.length} products have issues. Check console for details.`
          });
        } else if (missingInShopify.length === 0 && orphanedInShopify.length === 0) {
          console.log('✅ ✅ ✅ ALL PRODUCTS VERIFIED COMPLETE AND IN SYNC! ✅ ✅ ✅');
          toast.success('All products verified!', {
            description: `${allRoamProducts.length} products are in perfect sync with Roam API`
          });
        } else {
          toast.warning('Sync verification completed', {
            description: `Found ${missingInShopify.length} missing and ${orphanedInShopify.length} orphaned products`
          });
        }
      }
      
      // Complete!
      const syncTime = ((Date.now() - syncStartTime) / 1000).toFixed(1);
      const createdCount = allProductsForUpdate.filter(p => p.status === 'created').length;
      const updatedCount = allProductsForUpdate.filter(p => p.status === 'updated').length;
      const unchangedCount = allProductsForUpdate.filter(p => p.status === 'unchanged').length;
      const errorCount = allProductsForUpdate.filter(p => p.status === 'error').length;
      
      toast.success(`Full Sync Complete in ${syncTime}s! 🎉`, {
        description: `✅ Created: ${createdCount} | Updated: ${updatedCount} | Unchanged: ${unchangedCount} | Errors: ${errorCount}`
      });
      
    } catch (error) {
      toast.error('Sync failed', {
        description: error instanceof Error ? error.message : 'Unknown error'
      });
      console.error('Sync error:', error);
    } finally {
      setIsSyncing(false);
      setSyncProgress({ phase: 0, phaseName: '', current: 0, total: 0, itemsPerSecond: 0, estimatedTimeRemaining: 0 });
    }
  };

  const testSync = async () => {
    setIsTestMode(true);
    try {
      await fullSync(true);
    } finally {
      setIsTestMode(false);
    }
  };

  const syncNextBatch = async () => {
    const BATCH_SIZE = 50;
    
    // First, get total product count if we don't have it
    if (totalProductCount === 0) {
      const { data: roamData, error } = await supabase.functions.invoke('roam-list-products');
      if (error || !roamData.success) {
        toast.error('Failed to load product count');
        return;
      }
      const total = roamData.data.products.length;
      setTotalProductCount(total);
    }
    
    // Check if we've processed all products
    if (currentBatchOffset >= totalProductCount && totalProductCount > 0) {
      toast.info('All products synced!', {
        description: `Completed ${totalProductCount} products. Resetting to start.`
      });
      setCurrentBatchOffset(0);
      return;
    }
    
    try {
      await fullSync(false, currentBatchOffset, BATCH_SIZE);
      
      // Move to next batch
      const nextOffset = currentBatchOffset + BATCH_SIZE;
      setCurrentBatchOffset(nextOffset);
      
      const remaining = Math.max(0, totalProductCount - nextOffset);
      
      toast.success(`Batch complete! 🎉`, {
        description: `Processed products ${currentBatchOffset + 1}-${Math.min(currentBatchOffset + BATCH_SIZE, totalProductCount)}. ${remaining > 0 ? `${remaining} remaining` : 'All done!'}`
      });
      
    } catch (error) {
      toast.error('Batch sync failed', {
        description: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  };

  /**
   * Update collection metafields for countries that need updates
   */
  const updateCollectionMetafields = async (countryNames: string[]) => {
    if (countryNames.length === 0) {
      toast.info('No collections to update');
      return;
    }

    setIsUpdatingCollections(true);
    
    try {
      const collectionsData = countryNames.map(country => {
        const slug = country.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
        const handle = `esim-${slug}`;
        const meta = collectionMetadata[country];
        
        return {
          handle,
          minPrice: meta?.minPrice,
          bestNetwork: meta?.bestNetwork
        };
      });

      console.log(`🔄 Updating ${collectionsData.length} collections...`);

      const { data, error } = await supabase.functions.invoke('shopify-update-collection-metafields', {
        body: { collections: collectionsData }
      });

      if (error) {
        throw error;
      }

      if (data?.success) {
        toast.success(`Updated ${data.updated} collection(s)`, {
          description: data.errors?.length > 0 
            ? `${data.errors.length} failed` 
            : 'All metafields updated successfully'
        });
        
        setCollectionsNeedingUpdate([]);
        await analyzeProductsForCollections();
      }
    } catch (error) {
      console.error('Failed to update collections:', error);
      toast.error('Update failed', {
        description: error instanceof Error ? error.message : 'Unknown error'
      });
    } finally {
      setIsUpdatingCollections(false);
    }
  };

  /**
   * Update a single collection's metafields
   */
  const updateSingleCollection = async (countryName: string) => {
    setUpdatingCollectionHandle(countryName);
    await updateCollectionMetafields([countryName]);
    setUpdatingCollectionHandle(null);
  };

  /**
   * Create a single collection for a specific country/region
   */
  const createSingleCollection = async (countryName: string) => {
    console.log(`🚀 Creating collection for: ${countryName}`);
    setCreatingCollectionCountry(countryName);
    
    try {
      const meta = collectionMetadata[countryName];
      if (!meta) {
        throw new Error(`No metadata found for ${countryName}`);
      }

      const collectionsData = [{
        name: countryName,
        imageUrl: meta.imageUrl,
        minPrice: meta.minPrice,
        bestNetwork: meta.bestNetwork
      }];

      console.log(`Calling shopify-create-collections with:`, collectionsData);

      const { data, error } = await supabase.functions.invoke('shopify-create-collections', {
        body: { countries: collectionsData }
      });
      
      if (error) {
        console.error('Edge function error:', error);
        throw error;
      }
      
      console.log('Edge function response:', data);
      toast.success(`Collection created for ${countryName}`);
      
      // Refresh analysis to update the "Status" column
      console.log('Refreshing analysis...');
      await analyzeProductsForCollections();
      
    } catch (error) {
      console.error('Error creating collection:', error);
      toast.error(`Failed to create collection for ${countryName}`, {
        description: error instanceof Error ? error.message : 'Unknown error'
      });
    } finally {
      setCreatingCollectionCountry(null);
    }
  };

  const analyzeProductsForCollections = async () => {
    setIsAnalyzing(true);
    console.log('🚀 Starting comprehensive product and collection analysis...');
    
    try {
      // ============= STEP 1: Fetch ALL Products with Pagination =============
      console.log('📦 STEP 1: Fetching ALL products from Shopify...');
      let allProducts: any[] = [];
      let hasNextPage = true;
      let afterCursor: string | null = null;
      let pageCount = 0;
      
      while (hasNextPage) {
        pageCount++;
        console.log(`   📄 Fetching products page ${pageCount}...`);
        
        const data = await storefrontApiRequest(PRODUCTS_QUERY_PAGINATED, { 
          first: 250, 
          after: afterCursor 
        });
        
        const edges = data?.data?.products?.edges || [];
        allProducts = allProducts.concat(edges);
        
        hasNextPage = data?.data?.products?.pageInfo?.hasNextPage || false;
        afterCursor = data?.data?.products?.pageInfo?.endCursor || null;
        
        console.log(`   ✅ Page ${pageCount}: Fetched ${edges.length} products (Total so far: ${allProducts.length})`);
      }
      
      console.log(`✅ STEP 1 COMPLETE: Total products fetched: ${allProducts.length}`);
      
      // ============= STEP 2: Extract Unique Country Tags =============
      console.log('🏷️  STEP 2: Extracting unique country tags from all products...');
      const countrySet = new Set<string>();
      
      allProducts.forEach((product: any) => {
        const tags = product.node.tags || [];
        tags.forEach((tag: string) => {
          // Skip non-country tags (data sizes, durations, generic tags)
          if (
            tag === 'Single Region' || 
            tag === 'Multi Region' || 
            tag === 'eSIM' || 
            tag.match(/^\d+[GM]B$/) ||           // e.g., "5GB", "10GB"
            tag.match(/^\d+ (Days?|Months?)$/)   // e.g., "7 Days", "30 Days"
          ) {
            return;
          }
          // Add country/region names
          countrySet.add(tag);
        });
      });
      
      const discoveredCountriesList = Array.from(countrySet).sort();
      console.log(`✅ STEP 2 COMPLETE: Discovered ${discoveredCountriesList.length} unique countries/regions`);
      console.log(`   Sample countries: ${discoveredCountriesList.slice(0, 5).join(', ')}...`);
      setDiscoveredCountries(discoveredCountriesList);
      
      // ============= STEP 2.5: Calculate Collection Metadata from Products =============
      console.log('📊 STEP 2.5: Calculating collection metadata from products...');
      const metadata: Record<string, {
        imageUrl: string;
        minPrice: number;
        currency: string;
        bestNetwork: string;
        productCount: number;
      }> = {};

      discoveredCountriesList.forEach(tag => {
        // Find all products with this tag
        const productsInCollection = allProducts.filter(p => 
          p.node.tags?.some((t: string) => t === tag)
        );

        if (productsInCollection.length > 0) {
          // Prioritize single-country products for collection images
          // Filter to find products with only ONE country in their region codes
          const singleCountryProducts = productsInCollection.filter(p => {
            const regionCodesValue = p.node.regionCodes?.value || '';
            const countryCodeCount = regionCodesValue.split(',').filter(code => code.trim()).length;
            return countryCodeCount === 1;
          });

          // Use single-country product if available, otherwise fall back to first product
          const productForImage = singleCountryProducts.length > 0 
            ? singleCountryProducts[0].node 
            : productsInCollection[0].node;

          console.log(`   📸 Collection "${tag}": Using image from ${singleCountryProducts.length > 0 ? 'single-country' : 'multi-region'} product (${productForImage.title})`);

          const productImageUrl = productForImage.images?.edges?.[0]?.node?.url || '';

          // Determine collection type and appropriate image
          const isGlobal = tag === 'Global';
          const isMultiRegion = ['Europe', 'Asia', 'Africa', 'Caribbean', 'Central America', 'Middle East', 'North America', 'South America', 'Oceania'].includes(tag);
          
          // Option A: Use product images for all collection types (simplest approach)
          let imageUrl: string;
          if (isMultiRegion) {
            // Multi-region uses Wikimedia regional maps
            imageUrl = getCollectionImageUrl(tag, false, productImageUrl);
          } else {
            // Global and single countries: Use product image (prioritizing single-country products)
            imageUrl = productImageUrl;
          }

          // Find minimum price
          const prices = productsInCollection.map(p => 
            parseFloat(p.node.priceRange?.minVariantPrice?.amount || '0')
          );
          const minPrice = Math.min(...prices);
          const currency = productForImage.priceRange?.minVariantPrice?.currencyCode || 'USD';

          // Find best network (5G > 4G > 3G) - using helper function
          let bestNetwork = '3G';
          for (const p of productsInCollection) {
            const networkType = getBestNetworkType(p as ShopifyProduct);
            
            if (networkType === '5G') {
              bestNetwork = '5G';
              break; // Found best, exit early
            } else if (networkType === '4G' && bestNetwork !== '5G') {
              bestNetwork = '4G';
            }
          }

          metadata[tag] = {
            imageUrl,
            minPrice,
            currency,
            bestNetwork,
            productCount: productsInCollection.length
          };
        }
      });

      console.log(`✅ STEP 2.5 COMPLETE: Calculated metadata for ${Object.keys(metadata).length} collections`);
      console.log('   Sample metadata:', Object.entries(metadata).slice(0, 2));
      setCollectionMetadata(metadata);
      
      // ============= STEP 3: Fetch Existing Collections from Shopify =============
      console.log('📚 STEP 3: Fetching existing collections from Shopify...');
      const { data: collectionsData, error: collectionsError } = await supabase.functions.invoke(
        'shopify-list-collections'
      );
      
      if (collectionsError) {
        console.error('❌ Error fetching collections:', collectionsError);
        throw collectionsError;
      }
      
      const allExistingCollections = collectionsData?.collections || [];
      console.log(`✅ STEP 3 COMPLETE: Found ${allExistingCollections.length} total collections in Shopify`);
      console.log('📋 Raw collections data:', JSON.stringify(allExistingCollections, null, 2));
      setExistingCollections(allExistingCollections);
      
      // ============= STEP 4: Identify Existing eSIM Collections =============
      console.log('🔍 STEP 4: Identifying existing eSIM collections...');
      
      // Filter for eSIM-related collections (handle starts with "esim-" or title contains "eSIM")
      const existingEsimCollections = allExistingCollections.filter((c: any) => 
        c.handle?.startsWith('esim-') || c.title?.toLowerCase().includes('esim')
      );
      console.log(`   Found ${existingEsimCollections.length} existing eSIM collections`);
      
      // Extract country names from existing eSIM collections
      const existingCountriesSet = new Set<string>();
      console.log('🔍 Existing eSIM collections:', JSON.stringify(existingEsimCollections, null, 2));
      
      existingEsimCollections.forEach((collection: any) => {
        // Method 1: Extract from handle: "esim-united-states" -> "United States"
        if (collection.handle?.startsWith('esim-')) {
          const handleCountry = collection.handle
            .replace('esim-', '')
            .split('-')
            .map((word: string) => word.charAt(0).toUpperCase() + word.slice(1))
            .join(' ');
          existingCountriesSet.add(handleCountry);
        }
        
        // Method 2: Extract from title: "United States eSIMs" -> "United States"
        if (collection.title?.includes('eSIM')) {
          const titleCountry = collection.title
            .replace(/\s*eSIMs?$/i, '')
            .trim();
          existingCountriesSet.add(titleCountry);
        }
      });
      
      const existingCountries = Array.from(existingCountriesSet);
      console.log(`✅ STEP 4 COMPLETE: ${existingCountries.length} countries already have eSIM collections`);
      console.log(`   Sample existing: ${existingCountries.slice(0, 5).join(', ')}...`);
      
      // ============= STEP 4.5: Detect Collections Needing Updates =============
      console.log('🔍 STEP 4.5: Checking for collection metadata changes...');
      
      const collectionsToUpdate: string[] = [];
      
      for (const collection of existingEsimCollections) {
        const handle = collection.handle;
        
        let countryName = '';
        if (handle?.startsWith('esim-')) {
          countryName = handle
            .replace('esim-', '')
            .split('-')
            .map((word: string) => word.charAt(0).toUpperCase() + word.slice(1))
            .join(' ');
        }
        
        const calculatedMeta = metadata[countryName];
        
        if (calculatedMeta) {
          // Parse current values (now available from query)
          const currentMinPrice = collection.minPrice?.value 
            ? parseFloat(collection.minPrice.value) 
            : null;
          const currentBestNetwork = collection.bestNetwork?.value?.trim() || null;
          
          // Check for changes or missing metafields
          const metafieldsMissing = !collection.minPrice && !collection.bestNetwork;
          
          const priceChanged = currentMinPrice !== null && 
                              calculatedMeta.minPrice !== undefined &&
                              Math.abs(currentMinPrice - calculatedMeta.minPrice) > 0.01;
          
          const networkChanged = currentBestNetwork !== null && 
                                calculatedMeta.bestNetwork !== undefined &&
                                currentBestNetwork !== calculatedMeta.bestNetwork;
          
          if (metafieldsMissing || priceChanged || networkChanged) {
            const changeReason = metafieldsMissing ? 'Missing metafields' : 
                                priceChanged && networkChanged ? 'Both changed' :
                                priceChanged ? 'Price changed' : 'Network changed';
            
            console.log(`  ⚠️ ${countryName} needs update:`, {
              current: { 
                price: currentMinPrice, 
                network: currentBestNetwork,
                missing: metafieldsMissing 
              },
              new: { 
                price: calculatedMeta.minPrice, 
                network: calculatedMeta.bestNetwork 
              },
              reason: changeReason
            });
            collectionsToUpdate.push(countryName);
          }
        }
      }
      
      console.log(`✅ STEP 4.5 COMPLETE: ${collectionsToUpdate.length} collections need metadata updates`);
      setCollectionsNeedingUpdate(collectionsToUpdate);
      
      // ============= STEP 5: Determine NEW Collections Needed =============
      console.log('🆕 STEP 5: Determining which new collections need to be created...');
      
      const newCollectionsNeededList = discoveredCountriesList.filter(
        country => !existingCountriesSet.has(country)
      );
      
      console.log(`✅ STEP 5 COMPLETE: ${newCollectionsNeededList.length} new collections need to be created`);
      console.log(`   🔢 Breakdown: ${discoveredCountriesList.length} total - ${existingCountriesSet.size} existing = ${newCollectionsNeededList.length} needed`);
      
      // If user says there are NO collections but we think some exist, log the discrepancy
      if (allExistingCollections.length === 0 && newCollectionsNeededList.length !== discoveredCountriesList.length) {
        console.warn('⚠️ DISCREPANCY: No collections found but some countries marked as existing!');
        console.warn('   This indicates a logic bug. All countries should need creation.');
        // Force all to be "needs creation"
        setNewCollectionsNeeded(discoveredCountriesList);
      } else {
        setNewCollectionsNeeded(newCollectionsNeededList);
      }
      
      if (newCollectionsNeededList.length > 0) {
        console.log(`   Sample new collections: ${newCollectionsNeededList.slice(0, 5).join(', ')}...`);
      }
      
      // ============= STEP 6: Categorize Countries into Single vs Multi-Region =============
      console.log('📂 STEP 6: Categorizing countries...');
      const multiRegionKeywords = [
        'Africa', 'Asia', 'Europe', 'Caribbean', 'Central America', 
        'Middle East', 'North America', 'South America', 'Oceania',
        'Global', 'Regional', 'Worldwide'
      ];

      const singleCountriesList = discoveredCountriesList.filter(country => 
        !multiRegionKeywords.some(keyword => country.includes(keyword))
      );

      const multiRegionCountriesList = discoveredCountriesList.filter(country => 
        multiRegionKeywords.some(keyword => country.includes(keyword))
      );

      setSingleCountries(singleCountriesList);
      setMultiRegionCountries(multiRegionCountriesList);

      console.log(`   📍 Single Countries: ${singleCountriesList.length}`);
      console.log(`   🌍 Multi-Region: ${multiRegionCountriesList.length}`);
      
      // ============= FINAL SUMMARY =============
      console.log('═══════════════════════════════════════');
      console.log('🎉 ANALYSIS COMPLETE!');
      console.log(`📊 Total Products Analyzed: ${allProducts.length}`);
      console.log(`🌍 Unique Countries Found: ${discoveredCountriesList.length}`);
      console.log(`✅ Existing Collections: ${existingEsimCollections.length}`);
      console.log(`🆕 New Collections Needed: ${newCollectionsNeededList.length}`);
      console.log('═══════════════════════════════════════');
      
      // Show success toast
      toast.success('Analysis Complete!', {
        description: `Found ${discoveredCountriesList.length} countries. ${existingEsimCollections.length} collections exist. ${newCollectionsNeededList.length} new collections needed.`
      });
      
    } catch (error) {
      console.error('❌ ANALYSIS FAILED:', error);
      toast.error('Failed to analyze products and collections', {
        description: error instanceof Error ? error.message : 'Unknown error occurred'
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const createSmartCollections = async () => {
    if (newCollectionsNeeded.length === 0) {
      toast.info('No new collections to create', {
        description: 'All collections already exist!'
      });
      return;
    }
    
    setIsCreatingCollections(true);
    setCollectionsProgress({ current: 0, total: newCollectionsNeeded.length });
    setCollectionsResults({ created: [], existing: [], errors: [] });
    
    console.log(`🚀 Creating ${newCollectionsNeeded.length} new Smart Collections...`);
    
    try {
      // Prepare collection data with metadata
      const collectionsData = newCollectionsNeeded.map(country => {
        const meta = collectionMetadata[country];
        return {
          name: country,
          imageUrl: meta?.imageUrl || '',
          minPrice: meta?.minPrice,
          bestNetwork: meta?.bestNetwork
        };
      });

      // BATCH PROCESSING: Split into batches of 25
      const BATCH_SIZE = 25;
      const totalBatches = Math.ceil(collectionsData.length / BATCH_SIZE);
      
      console.log(`📦 Processing ${collectionsData.length} collections in ${totalBatches} batches of ${BATCH_SIZE}`);
      
      const allResults = {
        created: [] as string[],
        existing: [] as string[],
        errors: [] as string[]
      };

      for (let i = 0; i < totalBatches; i++) {
        const start = i * BATCH_SIZE;
        const end = Math.min(start + BATCH_SIZE, collectionsData.length);
        const batch = collectionsData.slice(start, end);
        
        console.log(`📤 Batch ${i + 1}/${totalBatches}: Processing collections ${start + 1}-${end}`);
        
        try {
          const { data, error } = await supabase.functions.invoke('shopify-create-collections', {
            body: { countries: batch }
          });
          
          if (error) {
            console.error(`❌ Batch ${i + 1} error:`, error);
            // Add all collections in this batch to errors
            batch.forEach(c => allResults.errors.push(`${c.name}: ${error.message}`));
          } else {
            console.log(`✅ Batch ${i + 1} complete:`, data.results);
            // Merge results
            allResults.created.push(...(data.results.created || []));
            allResults.existing.push(...(data.results.existing || []));
            allResults.errors.push(...(data.results.errors || []));
          }
          
          // Update progress
          const processedCount = Math.min(end, collectionsData.length);
          setCollectionsProgress({ current: processedCount, total: collectionsData.length });
          
          // Show progress toast
          toast.info(`Batch ${i + 1}/${totalBatches} complete`, {
            description: `Processed ${processedCount}/${collectionsData.length} collections`
          });
          
          // Delay between batches to avoid rate limiting (except for last batch)
          if (i < totalBatches - 1) {
            console.log('⏳ Waiting 500ms before next batch...');
            await new Promise(resolve => setTimeout(resolve, 500));
          }
          
        } catch (batchError) {
          console.error(`❌ Batch ${i + 1} failed:`, batchError);
          batch.forEach(c => allResults.errors.push(`${c.name}: ${batchError.message}`));
        }
      }
      
      console.log('✅ All batches complete:', allResults);
      setCollectionsResults(allResults);
      
      toast.success('Collections Creation Complete!', {
        description: `Created: ${allResults.created.length}, Already existed: ${allResults.existing.length}, Errors: ${allResults.errors.length}`
      });
      
      // Re-run analysis to refresh the UI with updated data
      console.log('🔄 Re-analyzing products and collections...');
      await analyzeProductsForCollections();
      
    } catch (error) {
      console.error('❌ Failed to create collections:', error);
      toast.error('Failed to create collections', {
        description: error instanceof Error ? error.message : 'Unknown error occurred'
      });
    } finally {
      setIsCreatingCollections(false);
    }
  };

  const cleanupDuplicates = async () => {
    setIsSyncing(true);
    try {
      console.log('🧹 Starting duplicate cleanup...');
      
      // Load all Shopify products
      const { data: shopifyData, error: shopifyError } = await supabase.functions.invoke('shopify-list-products', {
        body: { limit: 250 }
      });
      
      if (shopifyError) throw shopifyError;
      
      // Group products by title
      const productsByTitle = new Map<string, any[]>();
      shopifyData.products.forEach((p: any) => {
        const title = p.node.title;
        
        // Extract product_code metafield
        const productCodeMetafield = p.node.metafields?.edges?.find(
          (m: any) => m.node.namespace === 'roam' && m.node.key === 'product_code'
        );
        const hasMetafield = !!productCodeMetafield;
        
        if (!productsByTitle.has(title)) {
          productsByTitle.set(title, []);
        }
        productsByTitle.get(title)!.push({
          id: p.node.id.replace('gid://shopify/Product/', ''),
          title,
          sku: p.node.variants?.edges?.[0]?.node?.sku || '',
          price: p.node.variants?.edges?.[0]?.node?.price || '0',
          hasImage: p.node.images?.edges?.length > 0,
          hasMetafield, // Prioritize products with product_code metafield
          createdAt: p.node.createdAt
        });
      });
      
      // Find duplicates (products with same title)
      const duplicates: any[] = [];
      productsByTitle.forEach((products, title) => {
        if (products.length > 1) {
          // Sort: prioritize (1) has metafield, (2) has SKU, (3) has image
          const sorted = products.sort((a, b) => {
            const aScore = (a.hasMetafield ? 4 : 0) + (a.sku ? 2 : 0) + (a.hasImage ? 1 : 0);
            const bScore = (b.hasMetafield ? 4 : 0) + (b.sku ? 2 : 0) + (b.hasImage ? 1 : 0);
            return bScore - aScore; // Higher score first
          });
          
          const keepProduct = sorted[0];
          const deleteProducts = sorted.slice(1);
          
          duplicates.push({
            title,
            keep: keepProduct,
            delete: deleteProducts
          });
        }
      });
      
      if (duplicates.length === 0) {
        console.log('✅ No duplicates found!');
        toast.success('No duplicate products found');
        return;
      }
      
      console.log(`🔍 Found ${duplicates.length} duplicate product groups`);
      console.log('Duplicates:', duplicates);
      
      // Ask for confirmation
      const confirmDelete = window.confirm(
        `Found ${duplicates.length} duplicate product groups.\n\n` +
        `This will DELETE ${duplicates.reduce((sum, d) => sum + d.delete.length, 0)} old products.\n\n` +
        `The products WITH SKU and images will be kept.\n\n` +
        `Continue with cleanup?`
      );
      
      if (!confirmDelete) {
        console.log('❌ Cleanup cancelled by user');
        return;
      }
      
      // Delete duplicates one by one
      let deleted = 0;
      for (const dup of duplicates) {
        for (const product of dup.delete) {
          console.log(`🗑️ Deleting duplicate: ${product.title} (ID: ${product.id})`);
          
          const { error } = await supabase.functions.invoke('shopify-delete-product', {
            body: { productId: product.id }
          });
          
          if (error) {
            console.error(`Error deleting ${product.title}:`, error);
          } else {
            deleted++;
            console.log(`✅ Deleted: ${product.title}`);
          }
        }
      }
      
      toast.success(`🧹 Cleanup complete! Deleted ${deleted} duplicate products`);
      
    } catch (error) {
      console.error('Cleanup error:', error);
      toast.error('Failed to clean up duplicates');
    } finally {
      setIsSyncing(false);
    }
  };

  const setAllProductsNoShipping = async () => {
    setIsSettingNoShipping(true);
    setNoShippingResults(null);
    
    try {
      console.log('🚚 Setting all products to no shipping required...');
      
      const { data, error } = await supabase.functions.invoke('shopify-set-no-shipping', {
        body: {}
      });
      
      if (error) throw error;
      
      console.log('✅ No shipping update complete:', data);
      setNoShippingResults(data);
      
      toast.success('Products updated successfully!', {
        description: `Updated: ${data.updated}, Already correct: ${data.skipped}, Errors: ${data.errors.length}`
      });
      
    } catch (error) {
      console.error('❌ Failed to update products:', error);
      toast.error('Failed to update products', {
        description: error instanceof Error ? error.message : 'Unknown error'
      });
    } finally {
      setIsSettingNoShipping(false);
    }
  };

  return (
    <>
      <Header />
      <div className="container mx-auto py-8 px-4 max-w-4xl">
      <h1 className="text-3xl font-bold mb-6">Shopify Metafield Setup</h1>
      
      <Card className="p-6 mb-6">
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold mb-2">Step 0: Enable Storefront API Access</h2>
            <p className="text-sm text-muted-foreground mb-3">
              One-time setup to expose metafields to your storefront. This allows the frontend to display product data.
            </p>
            <Button 
              onClick={setupStorefrontAccess}
              disabled={isSettingUpStorefront || storefrontSetup}
              variant="secondary"
            >
              {isSettingUpStorefront && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {storefrontSetup ? '✓ Storefront Access Enabled' : '🔓 Enable Storefront API Access'}
            </Button>
            {storefrontSetup && (
              <p className="text-sm text-green-600 mt-2">
                ✓ All 8 metafields are now accessible to the frontend
              </p>
            )}
          </div>

          <div className="border-t pt-4 mt-4">
            <Button 
              onClick={() => {
                setShowDefinitions(!showDefinitions);
                if (!showDefinitions && definitions.length === 0) {
                  loadDefinitions();
                }
              }}
              variant="outline"
              size="sm"
            >
              <Eye className="w-4 h-4 mr-2" />
              {showDefinitions ? 'Hide' : 'View'} Metafield Definitions
            </Button>

            {showDefinitions && (
              <div className="mt-4 space-y-2">
                {isLoadingDefinitions ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Loading definitions...
                  </div>
                ) : definitions.length > 0 ? (
                  <>
                    <p className="text-sm font-medium">API Version: 2025-07 ✅</p>
                    <div className="space-y-2">
                      {definitions.map((def) => (
                        <div key={def.id} className="p-3 bg-muted rounded-lg text-xs">
                          <div className="font-medium">roam.{def.key}</div>
                          <div className="text-muted-foreground mt-1">
                            • Type: {def.type.name}
                          </div>
                          <div className="text-muted-foreground">
                            • Storefront Access: {def.access.storefront === 'PUBLIC_READ' ? '✅ PUBLIC_READ' : '❌ ' + def.access.storefront}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">No definitions found</p>
                )}
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Smart Collections Management */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileJson className="w-5 h-5" />
            Smart Collections Management
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Create Shopify Smart Collections for each country/region to enable efficient product querying. 
            This allows the storefront to fetch products by collection instead of loading all 1200+ products.
          </p>
          
            <div className="space-y-3">
              <div className="flex gap-2 flex-wrap">
                <Button 
                  onClick={analyzeProductsForCollections}
                  disabled={isAnalyzing}
                  variant="outline"
                >
                  {isAnalyzing && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  Analyze Products & Discover Countries
                </Button>
                
                <Button 
                  onClick={createCollectionMetafieldDefinitions}
                  disabled={isCreatingCollectionMetafields}
                  variant={collectionMetafieldsCreated ? "outline" : "default"}
                  size="sm"
                >
                  {isCreatingCollectionMetafields && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  {collectionMetafieldsCreated ? '✓ Metafield Definitions Created' : 'Create Collection Metafield Definitions'}
                </Button>
                
                {discoveredCountries.length > 0 && (
                  <Button 
                    onClick={() => setShowImagePreview(!showImagePreview)}
                    variant="outline"
                    size="sm"
                  >
                    <Image className="w-4 h-4 mr-2" />
                    {showImagePreview ? 'Hide' : 'Preview'} Collection Images
                  </Button>
                )}
              </div>
              
              {/* Image Preview Section */}
              {showImagePreview && discoveredCountries.length > 0 && (
                <div className="border rounded-lg p-4 bg-card space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold flex items-center gap-2">
                      <Image className="w-4 h-4" />
                      Collection Images Preview
                    </h3>
                    <Badge variant="outline">{Object.keys(collectionMetadata).length} Collections</Badge>
                  </div>
                  
                  {/* Multi-Region Images */}
                  <div>
                    <h4 className="text-xs font-medium text-muted-foreground mb-2">Multi-Region Collections (Wikimedia)</h4>
                    <div className="grid grid-cols-3 gap-3">
                      {Object.entries(REGIONAL_IMAGES).map(([region, url]) => {
                        const meta = collectionMetadata[region];
                        return (
                          <div key={region} className="border rounded-lg overflow-hidden bg-background">
                            <div className="aspect-video bg-muted relative">
                              <img 
                                src={url} 
                                alt={region}
                                className="w-full h-full object-cover"
                                onError={(e) => {
                                  e.currentTarget.src = 'https://images.unsplash.com/photo-1526778548025-fa2f459cd5c1?w=800&h=600&fit=crop';
                                }}
                              />
                            </div>
                            <div className="p-2 space-y-1">
                              <div className="text-xs font-medium">{region}</div>
                              {meta && (
                                <div className="text-xs text-muted-foreground">
                                  {meta.productCount} plans · From ${meta.minPrice.toFixed(2)} · {meta.bestNetwork}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  
                  {/* Global Collection */}
                  {collectionMetadata['Global'] && (
                    <div>
                      <h4 className="text-xs font-medium text-muted-foreground mb-2">Global Collection (Product Image)</h4>
                      <div className="border rounded-lg overflow-hidden bg-background max-w-xs">
                        <div className="aspect-video bg-muted relative">
                          <img 
                            src={collectionMetadata['Global'].imageUrl} 
                            alt="Global"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-2 space-y-1">
                          <div className="text-xs font-medium">Global</div>
                          <div className="text-xs text-muted-foreground">
                            {collectionMetadata['Global'].productCount} plans · 
                            From ${collectionMetadata['Global'].minPrice.toFixed(2)} · 
                            {collectionMetadata['Global'].bestNetwork}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                  
                  {/* Sample Single Countries (First 6) */}
                  {singleCountries.length > 0 && (
                    <div>
                      <h4 className="text-xs font-medium text-muted-foreground mb-2">
                        Sample Single Countries (Flagpedia) - Showing {Math.min(6, singleCountries.length)} of {singleCountries.length}
                      </h4>
                      <div className="grid grid-cols-6 gap-3">
                        {singleCountries.slice(0, 6).map((country) => {
                          const meta = collectionMetadata[country];
                          return meta ? (
                            <div key={country} className="border rounded-lg overflow-hidden bg-background">
                              <div className="aspect-video bg-muted relative">
                                <img 
                                  src={meta.imageUrl} 
                                  alt={country}
                                  className="w-full h-full object-cover"
                                  onError={(e) => {
                                    e.currentTarget.src = 'https://images.unsplash.com/photo-1526778548025-fa2f459cd5c1?w=800&h=600&fit=crop';
                                  }}
                                />
                              </div>
                              <div className="p-2">
                                <div className="text-xs font-medium truncate">{country}</div>
                                <div className="text-xs text-muted-foreground">{meta.productCount} plans</div>
                              </div>
                            </div>
                          ) : null;
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
              
              {/* Analysis Results - Preview */}
              {discoveredCountries.length > 0 && (
                <div className="space-y-3 border rounded-lg p-4 bg-card">
                  {/* Summary Stats */}
                  <div className="grid grid-cols-4 gap-3 text-center">
                    <div className="p-2 rounded bg-muted">
                      <div className="text-2xl font-bold text-primary">{discoveredCountries.length}</div>
                      <div className="text-xs text-muted-foreground">Total Countries</div>
                    </div>
                    <div className="p-2 rounded bg-muted">
                      <div className="text-2xl font-bold text-green-600">{existingCollections.length}</div>
                      <div className="text-xs text-muted-foreground">Existing Collections</div>
                    </div>
                    <div className="p-2 rounded bg-muted">
                      <div className="text-2xl font-bold text-blue-600">{newCollectionsNeeded.length}</div>
                      <div className="text-xs text-muted-foreground">New Needed</div>
                    </div>
                    <div className="p-2 rounded bg-muted">
                      <div className="text-2xl font-bold text-orange-600">{collectionsNeedingUpdate.length}</div>
                      <div className="text-xs text-muted-foreground">Need Updates</div>
                    </div>
                  </div>
                  
                  <Separator />
                  
                  {/* Existing Collections */}
                  {existingCollections.length > 0 && (
                    <div>
                      <div className="text-sm font-medium flex items-center gap-2 mb-2">
                        <CheckCircle2 className="w-4 h-4 text-green-500" />
                        Existing Collections ({existingCollections.length})
                      </div>
                      <div className="text-xs text-muted-foreground max-h-24 overflow-y-auto p-2 bg-muted rounded">
                        {existingCollections.map(c => c.title).join(', ')}
                      </div>
                    </div>
                  )}
                  
                  {/* New Collections to Create */}
                  {newCollectionsNeeded.length > 0 && (
                    <>
                      <Separator />
                      <div>
                        <div className="text-sm font-medium flex items-center gap-2 mb-2">
                          <Plus className="w-4 h-4 text-blue-500" />
                          New Collections to Create ({newCollectionsNeeded.length})
                        </div>
                        <div className="text-xs max-h-48 overflow-y-auto bg-muted p-2 rounded space-y-1">
                          {newCollectionsNeeded.map((country, i) => {
                            const slug = country.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
                            return (
                              <div key={i} className="py-1 flex items-start gap-2">
                                <span className="text-green-600">✓</span>
                                <div className="flex-1">
                                  <div className="font-medium">{country} eSIMs</div>
                                  <div className="text-muted-foreground">handle: esim-{slug}</div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  )}
                  
                  {/* Single Countries Table */}
                  {singleCountries.length > 0 && (
                    <>
                      <Separator />
                      <div>
                        <div className="text-sm font-medium flex items-center gap-2 mb-3">
                          <Globe className="w-4 h-4" />
                          Single Countries ({singleCountries.length})
                        </div>
                        
                        <div className="border rounded-lg overflow-hidden">
                          <div className="max-h-[300px] overflow-y-auto">
                            <Table>
                              <TableHeader className="sticky top-0 bg-background z-10">
                                <TableRow>
                                  <TableHead className="w-12">#</TableHead>
                                  <TableHead>Country</TableHead>
                                  <TableHead>Preview</TableHead>
                                  <TableHead className="text-center">Current Price</TableHead>
                                  <TableHead className="text-center">New Price</TableHead>
                                  <TableHead className="text-center">Current Network</TableHead>
                                  <TableHead className="text-center">New Network</TableHead>
                                  <TableHead>Plans</TableHead>
                                  <TableHead>Tag Used</TableHead>
                                  <TableHead>Collection Handle</TableHead>
                                  <TableHead className="text-center">Status</TableHead>
                                  <TableHead className="text-center">Update Status</TableHead>
                                  <TableHead className="text-center">Action</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {singleCountries.map((country, index) => {
                                  const slug = country.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
                                  const handle = `esim-${slug}`;
                                  const hasCollection = !newCollectionsNeeded.includes(country);
                                  const meta = collectionMetadata[country];
                                  
                                  // Find existing collection data
                                  const existingCollection = existingCollections.find((c: any) => {
                                    const handleCountry = c.handle
                                      ?.replace('esim-', '')
                                      .split('-')
                                      .map((w: string) => w.charAt(0).toUpperCase() + w.slice(1))
                                      .join(' ');
                                    return handleCountry === country;
                                  });
                                  
                                  const currentPrice = existingCollection?.minPrice?.value ? parseFloat(existingCollection.minPrice.value) : null;
                                  const newPrice = meta?.minPrice;
                                  const currentNetwork = existingCollection?.bestNetwork?.value?.trim() || null;
                                  const newNetwork = meta?.bestNetwork;
                                  
                                  // Calculate update status
                                  const metafieldsMissing = hasCollection && !existingCollection?.minPrice && !existingCollection?.bestNetwork;
                                  const priceChanged = currentPrice !== null && newPrice !== undefined && 
                                                      Math.abs(currentPrice - newPrice) > 0.01;
                                  const networkChanged = currentNetwork !== null && newNetwork !== undefined && 
                                                        currentNetwork !== newNetwork;
                                  
                                  let updateStatusLabel = '-';
                                  let updateStatusClass = 'text-muted-foreground';
                                  let UpdateIcon = null;
                                  
                                  if (!hasCollection) {
                                    updateStatusLabel = '-';
                                  } else if (metafieldsMissing) {
                                    updateStatusLabel = 'Missing Data';
                                    updateStatusClass = 'text-red-600';
                                    UpdateIcon = AlertTriangle;
                                  } else if (priceChanged && networkChanged) {
                                    updateStatusLabel = 'Both Changed';
                                    updateStatusClass = 'text-orange-600';
                                    UpdateIcon = AlertTriangle;
                                  } else if (priceChanged) {
                                    updateStatusLabel = 'Price Changed';
                                    updateStatusClass = 'text-orange-600';
                                    UpdateIcon = AlertTriangle;
                                  } else if (networkChanged) {
                                    updateStatusLabel = 'Network Changed';
                                    updateStatusClass = 'text-orange-600';
                                    UpdateIcon = AlertTriangle;
                                  } else {
                                    updateStatusLabel = 'Up to Date';
                                    updateStatusClass = 'text-green-600';
                                    UpdateIcon = CheckCircle2;
                                  }
                                  
                                  return (
                                    <TableRow key={index}>
                                      <TableCell className="text-muted-foreground">{index + 1}</TableCell>
                                      <TableCell className="font-medium">{country}</TableCell>
                                      <TableCell>
                                        {meta?.imageUrl ? (
                                          <img src={meta.imageUrl} alt={country} className="h-10 w-10 object-cover rounded" />
                                        ) : (
                                          <div className="h-10 w-10 bg-muted rounded flex items-center justify-center">
                                            <Globe className="h-5 w-5 text-muted-foreground" />
                                          </div>
                                        )}
                                      </TableCell>
                                      <TableCell className="text-center text-sm">
                                        {!hasCollection || currentPrice === null ? (
                                          <span className="text-xs text-muted-foreground">-</span>
                                        ) : (
                                          `$${currentPrice.toFixed(2)}`
                                        )}
                                      </TableCell>
                                      <TableCell className="text-center text-sm font-semibold">
                                        {newPrice !== undefined ? (
                                          <span className={priceChanged ? 'text-orange-600' : ''}>
                                            ${newPrice.toFixed(2)}
                                          </span>
                                        ) : (
                                          <span className="text-xs text-muted-foreground">-</span>
                                        )}
                                      </TableCell>
                                      <TableCell className="text-center text-sm">
                                        {!hasCollection || !currentNetwork ? (
                                          <span className="text-xs text-muted-foreground">-</span>
                                        ) : (
                                          <span className="text-xs bg-muted px-2 py-1 rounded">{currentNetwork}</span>
                                        )}
                                      </TableCell>
                                      <TableCell className="text-center text-sm font-semibold">
                                        {newNetwork ? (
                                          <span className={`text-xs px-2 py-1 rounded ${networkChanged ? 'bg-orange-100 text-orange-600' : 'bg-muted'}`}>
                                            {newNetwork}
                                          </span>
                                        ) : (
                                          <span className="text-xs text-muted-foreground">-</span>
                                        )}
                                      </TableCell>
                                      <TableCell className="text-sm">
                                        {meta ? `${meta.productCount}` : '-'}
                                      </TableCell>
                                      <TableCell className="text-xs font-mono bg-muted/30 rounded px-2 py-1">
                                        {country}
                                      </TableCell>
                                      <TableCell className="text-xs text-muted-foreground font-mono">
                                        {handle}
                                      </TableCell>
                                      <TableCell className="text-center">
                                        {hasCollection ? (
                                          <div className="inline-flex items-center gap-1 text-green-600 text-xs">
                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                            <span>Created</span>
                                          </div>
                                        ) : (
                                          <div className="inline-flex items-center gap-1 text-orange-600 text-xs">
                                            <Plus className="w-3.5 h-3.5" />
                                            <span>Needs Creation</span>
                                          </div>
                                        )}
                                      </TableCell>
                                      <TableCell className="text-center">
                                        <div className={`inline-flex items-center gap-1 text-xs ${updateStatusClass}`}>
                                          {UpdateIcon && <UpdateIcon className="w-3.5 h-3.5" />}
                                          <span>{updateStatusLabel}</span>
                                        </div>
                                      </TableCell>
                                      <TableCell className="text-center">
                                        {!hasCollection ? (
                                          <Button 
                                            size="sm" 
                                            variant="outline"
                                            onClick={() => createSingleCollection(country)}
                                            disabled={creatingCollectionCountry === country}
                                          >
                                            {creatingCollectionCountry === country && (
                                              <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                                            )}
                                            Create
                                          </Button>
                                        ) : collectionsNeedingUpdate.includes(country) ? (
                                          <Button 
                                            size="sm" 
                                            variant="outline"
                                            onClick={() => updateSingleCollection(country)}
                                            disabled={updatingCollectionHandle === country}
                                          >
                                            {updatingCollectionHandle === country && (
                                              <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                                            )}
                                            <RefreshCw className="w-3 h-3 mr-1" />
                                            Update
                                          </Button>
                                        ) : (
                                          <span className="text-xs text-muted-foreground">-</span>
                                        )}
                                      </TableCell>
                                    </TableRow>
                                  );
                                })}
                              </TableBody>
                            </Table>
                          </div>
                        </div>
                        
                        <div className="mt-2 text-xs text-muted-foreground">
                          {singleCountries.filter(c => !newCollectionsNeeded.includes(c)).length} created, {' '}
                          {singleCountries.filter(c => newCollectionsNeeded.includes(c)).length} need creation
                        </div>
                      </div>
                    </>
                  )}

                  {/* Multi-Region Collections Table */}
                  {multiRegionCountries.length > 0 && (
                    <>
                      <Separator />
                      <div>
                        <div className="text-sm font-medium flex items-center gap-2 mb-3">
                          <Globe2 className="w-4 h-4" />
                          Multi-Region Collections ({multiRegionCountries.length})
                        </div>
                        
                        <div className="border rounded-lg overflow-hidden">
                          <div className="max-h-[300px] overflow-y-auto">
                            <Table>
                              <TableHeader className="sticky top-0 bg-background z-10">
                                <TableRow>
                                  <TableHead className="w-12">#</TableHead>
                                  <TableHead>Region</TableHead>
                                  <TableHead>Preview</TableHead>
                                  <TableHead className="text-center">Current Price</TableHead>
                                  <TableHead className="text-center">New Price</TableHead>
                                  <TableHead className="text-center">Current Network</TableHead>
                                  <TableHead className="text-center">New Network</TableHead>
                                  <TableHead>Plans</TableHead>
                                  <TableHead>Tag Used</TableHead>
                                  <TableHead>Collection Handle</TableHead>
                                  <TableHead className="text-center">Status</TableHead>
                                  <TableHead className="text-center">Update Status</TableHead>
                                  <TableHead className="text-center">Action</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {multiRegionCountries.map((country, index) => {
                                  const slug = country.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
                                  const handle = `esim-${slug}`;
                                  const hasCollection = !newCollectionsNeeded.includes(country);
                                  const meta = collectionMetadata[country];
                                  
                                  // Find existing collection data
                                  const existingCollection = existingCollections.find((c: any) => {
                                    const handleCountry = c.handle
                                      ?.replace('esim-', '')
                                      .split('-')
                                      .map((w: string) => w.charAt(0).toUpperCase() + w.slice(1))
                                      .join(' ');
                                    return handleCountry === country;
                                  });
                                  
                                  const currentPrice = existingCollection?.minPrice?.value ? parseFloat(existingCollection.minPrice.value) : null;
                                  const newPrice = meta?.minPrice;
                                  const currentNetwork = existingCollection?.bestNetwork?.value?.trim() || null;
                                  const newNetwork = meta?.bestNetwork;
                                  
                                  // Calculate update status
                                  const metafieldsMissing = hasCollection && !existingCollection?.minPrice && !existingCollection?.bestNetwork;
                                  const priceChanged = currentPrice !== null && newPrice !== undefined && 
                                                      Math.abs(currentPrice - newPrice) > 0.01;
                                  const networkChanged = currentNetwork !== null && newNetwork !== undefined && 
                                                        currentNetwork !== newNetwork;
                                  
                                  let updateStatusLabel = '-';
                                  let updateStatusClass = 'text-muted-foreground';
                                  let UpdateIcon = null;
                                  
                                  if (!hasCollection) {
                                    updateStatusLabel = '-';
                                  } else if (metafieldsMissing) {
                                    updateStatusLabel = 'Missing Data';
                                    updateStatusClass = 'text-red-600';
                                    UpdateIcon = AlertTriangle;
                                  } else if (priceChanged && networkChanged) {
                                    updateStatusLabel = 'Both Changed';
                                    updateStatusClass = 'text-orange-600';
                                    UpdateIcon = AlertTriangle;
                                  } else if (priceChanged) {
                                    updateStatusLabel = 'Price Changed';
                                    updateStatusClass = 'text-orange-600';
                                    UpdateIcon = AlertTriangle;
                                  } else if (networkChanged) {
                                    updateStatusLabel = 'Network Changed';
                                    updateStatusClass = 'text-orange-600';
                                    UpdateIcon = AlertTriangle;
                                  } else {
                                    updateStatusLabel = 'Up to Date';
                                    updateStatusClass = 'text-green-600';
                                    UpdateIcon = CheckCircle2;
                                  }
                                  
                                  return (
                                    <TableRow key={index}>
                                      <TableCell className="text-muted-foreground">{index + 1}</TableCell>
                                      <TableCell className="font-medium">{country}</TableCell>
                                      <TableCell>
                                        {meta?.imageUrl ? (
                                          <img src={meta.imageUrl} alt={country} className="h-10 w-10 object-cover rounded" />
                                        ) : (
                                          <div className="h-10 w-10 bg-muted rounded flex items-center justify-center">
                                            <Globe2 className="h-5 w-5 text-primary" />
                                          </div>
                                        )}
                                      </TableCell>
                                      <TableCell className="text-center text-sm">
                                        {!hasCollection || currentPrice === null ? (
                                          <span className="text-xs text-muted-foreground">-</span>
                                        ) : (
                                          `$${currentPrice.toFixed(2)}`
                                        )}
                                      </TableCell>
                                      <TableCell className="text-center text-sm font-semibold">
                                        {newPrice !== undefined ? (
                                          <span className={priceChanged ? 'text-orange-600' : ''}>
                                            ${newPrice.toFixed(2)}
                                          </span>
                                        ) : (
                                          <span className="text-xs text-muted-foreground">-</span>
                                        )}
                                      </TableCell>
                                      <TableCell className="text-center text-sm">
                                        {!hasCollection || !currentNetwork ? (
                                          <span className="text-xs text-muted-foreground">-</span>
                                        ) : (
                                          <span className="text-xs bg-muted px-2 py-1 rounded">{currentNetwork}</span>
                                        )}
                                      </TableCell>
                                      <TableCell className="text-center text-sm font-semibold">
                                        {newNetwork ? (
                                          <span className={`text-xs px-2 py-1 rounded ${networkChanged ? 'bg-orange-100 text-orange-600' : 'bg-muted'}`}>
                                            {newNetwork}
                                          </span>
                                        ) : (
                                          <span className="text-xs text-muted-foreground">-</span>
                                        )}
                                      </TableCell>
                                      <TableCell className="text-sm">
                                        {meta ? `${meta.productCount}` : '-'}
                                      </TableCell>
                                      <TableCell className="text-xs font-mono bg-muted/30 rounded px-2 py-1">
                                        {country}
                                      </TableCell>
                                      <TableCell className="text-xs text-muted-foreground font-mono">
                                        {handle}
                                      </TableCell>
                                      <TableCell className="text-center">
                                        {hasCollection ? (
                                          <div className="inline-flex items-center gap-1 text-green-600 text-xs">
                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                            <span>Created</span>
                                          </div>
                                        ) : (
                                          <div className="inline-flex items-center gap-1 text-orange-600 text-xs">
                                            <Plus className="w-3.5 h-3.5" />
                                            <span>Needs Creation</span>
                                          </div>
                                        )}
                                      </TableCell>
                                      <TableCell className="text-center">
                                        <div className={`inline-flex items-center gap-1 text-xs ${updateStatusClass}`}>
                                          {UpdateIcon && <UpdateIcon className="w-3.5 h-3.5" />}
                                          <span>{updateStatusLabel}</span>
                                        </div>
                                      </TableCell>
                                      <TableCell className="text-center">
                                        {!hasCollection ? (
                                          <Button 
                                            size="sm" 
                                            variant="outline"
                                            onClick={() => createSingleCollection(country)}
                                            disabled={creatingCollectionCountry === country}
                                          >
                                            {creatingCollectionCountry === country && (
                                              <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                                            )}
                                            Create
                                          </Button>
                                        ) : collectionsNeedingUpdate.includes(country) ? (
                                          <Button 
                                            size="sm" 
                                            variant="outline"
                                            onClick={() => updateSingleCollection(country)}
                                            disabled={updatingCollectionHandle === country}
                                          >
                                            {updatingCollectionHandle === country && (
                                              <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                                            )}
                                            <RefreshCw className="w-3 h-3 mr-1" />
                                            Update
                                          </Button>
                                        ) : (
                                          <span className="text-xs text-muted-foreground">-</span>
                                        )}
                                      </TableCell>
                                    </TableRow>
                                  );
                                })}
                              </TableBody>
                            </Table>
                          </div>
                        </div>
                        
                        <div className="mt-2 text-xs text-muted-foreground">
                          {multiRegionCountries.filter(c => !newCollectionsNeeded.includes(c)).length} created, {' '}
                          {multiRegionCountries.filter(c => newCollectionsNeeded.includes(c)).length} need creation
                        </div>
                      </div>
                    </>
                  )}
                  
                  {newCollectionsNeeded.length === 0 && discoveredCountries.length > 0 && (
                    <>
                      <Separator />
                      <div className="text-sm text-green-600 bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-900 rounded-lg p-3 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>All collections already exist! ✅ Your store is fully set up with {discoveredCountries.length} country collections.</span>
                      </div>
                    </>
                  )}
                </div>
              )}
              
              {/* Create Button - Only show if new collections needed */}
              {newCollectionsNeeded.length > 0 && (
                <Button 
                  onClick={createSmartCollections}
                  disabled={isCreatingCollections}
                  className="w-full"
                >
                  {isCreatingCollections && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  Confirm & Create {newCollectionsNeeded.length} New Collections
                </Button>
              )}
              
              {/* Update Collections Button - Show if collections need metadata updates */}
              {collectionsNeedingUpdate.length > 0 && (
                <Button 
                  onClick={() => updateCollectionMetafields(collectionsNeedingUpdate)}
                  disabled={isUpdatingCollections}
                  variant="secondary"
                  className="w-full"
                >
                  {isUpdatingCollections && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  <RefreshCw className="w-4 h-4 mr-2" />
                  Update {collectionsNeedingUpdate.length} Collection Metafields
                </Button>
              )}
              
              {/* Progress Bar */}
              {isCreatingCollections && collectionsProgress && (
                <div className="space-y-2 p-3 bg-muted rounded-lg">
                  <div className="flex justify-between text-sm text-muted-foreground">
                    <span>Creating collections...</span>
                    <span className="font-medium">{collectionsProgress.current} / {collectionsProgress.total}</span>
                  </div>
                  <Progress 
                    value={(collectionsProgress.current / collectionsProgress.total) * 100} 
                    className="h-2"
                  />
                </div>
              )}
              
              {collectionsResults.created.length > 0 || collectionsResults.existing.length > 0 ? (
                <div className="p-3 bg-background rounded-lg border text-sm space-y-2">
                  <div className="font-medium">Creation Results:</div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-green-500" />
                      Created: {collectionsResults.created.length}
                    </div>
                    <div className="flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 text-yellow-500" />
                      Existing: {collectionsResults.existing.length}
                    </div>
                    <div className="flex items-center gap-1">
                      <XCircle className="w-3 h-3 text-red-500" />
                      Errors: {collectionsResults.errors.length}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
        </CardContent>
      </Card>

      <Card className="p-6 mb-6 border-purple-200 bg-purple-50/50">
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold mb-2">📋 Order Metafield Definitions</h2>
            <p className="text-sm text-muted-foreground mb-3">
              Create metafield definitions for eSIM order data. This makes order metafields visible in Shopify admin and accessible in email templates.
            </p>
            <Button 
              onClick={createOrderMetafieldDefinitions}
              disabled={isCreatingOrderMetafields || orderMetafieldsCreated}
              variant="outline"
            >
              {isCreatingOrderMetafields && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {orderMetafieldsCreated ? '✓ Order Metafields Defined' : '📋 Create Order Metafield Definitions'}
            </Button>
            {orderMetafieldsCreated && (
              <p className="text-sm text-green-600 mt-2">
                ✓ Order metafields (QR code, ICCID, activation code) are now visible in admin
              </p>
            )}
          </div>
        </div>
      </Card>

      <Card className="p-6 mb-6 border-blue-200 bg-blue-50/50">
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold mb-2 flex items-center gap-2">
              🔍 Metafield Visibility Diagnostics
            </h2>
            <p className="text-sm text-muted-foreground mb-3">
              Compare Admin API vs Storefront API to identify visibility issues
            </p>
            
            <div className="flex gap-2">
              <Button 
                onClick={runDiagnostics}
                disabled={isRunningDiagnostics}
                variant="outline"
              >
                {isRunningDiagnostics ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Running...
                  </>
                ) : (
                  <>
                    🔍 Run Diagnostics
                  </>
                )}
              </Button>

              {diagnosticResults.length > 0 && diagnosticResults.some(r => r.status === 'not_linked') && (
                <Button 
                  onClick={autoFix}
                  disabled={isFixing}
                  variant="default"
                >
                  {isFixing ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Fixing... {fixProgress.phase}/3
                    </>
                  ) : (
                    <>
                      ⚡ Auto-Fix: Re-link All Metafields
                    </>
                  )}
                </Button>
              )}
            </div>

            {isFixing && (
              <div className="mt-4 space-y-2">
                <Progress value={(fixProgress.phase / 3) * 100} />
                <p className="text-sm text-muted-foreground">
                  Phase {fixProgress.phase}/3
                  {fixProgress.phase === 3 && `: Processing ${fixProgress.current}/${fixProgress.total} products`}
                </p>
              </div>
            )}

            {diagnosticResults.length > 0 && (
              <div className="mt-4 space-y-3">
                <div className="border rounded-lg overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-muted">
                      <tr>
                        <th className="text-left p-2 font-medium">Product</th>
                        <th className="text-center p-2 font-medium">Admin API</th>
                        <th className="text-center p-2 font-medium">Storefront API</th>
                        <th className="text-left p-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {diagnosticResults.map((result) => (
                        <tr key={result.productId} className="border-t">
                          <td className="p-2">{result.productTitle}</td>
                          <td className="text-center p-2">
                            <span className={result.adminMetafields === 8 ? 'text-green-600' : 'text-red-600'}>
                              {result.adminMetafields}/8 {result.adminMetafields === 8 ? '✅' : '❌'}
                            </span>
                          </td>
                          <td className="text-center p-2">
                            <span className={result.storefrontMetafields === 8 ? 'text-green-600' : 'text-red-600'}>
                              {result.storefrontMetafields}/8 {result.storefrontMetafields === 8 ? '✅' : '❌'}
                            </span>
                          </td>
                          <td className="p-2 text-xs">
                            {result.status === 'perfect' && <span className="text-green-600">{result.issueDescription}</span>}
                            {result.status === 'not_linked' && <span className="text-yellow-600">{result.issueDescription}</span>}
                            {result.status === 'missing_admin' && <span className="text-red-600">{result.issueDescription}</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="p-3 bg-muted rounded-lg text-sm">
                  <div className="font-medium mb-1">📊 Summary:</div>
                  <div className="text-muted-foreground space-y-1">
                    <div>• Admin API: {diagnosticResults.filter(r => r.adminMetafields === 8).length}/{diagnosticResults.length} products have complete metafields</div>
                    <div>• Storefront API: {diagnosticResults.filter(r => r.storefrontMetafields === 8).length}/{diagnosticResults.length} products visible</div>
                    {diagnosticResults.some(r => r.status === 'not_linked') && (
                      <div className="text-yellow-600 mt-2 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                        <span>Issue: Metafield values not linked to definitions. Click "Auto-Fix" to resolve.</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </Card>
      
      <Card className="p-6 mb-6 border-amber-200 bg-amber-50/50">
        <CardHeader className="p-0 mb-4">
          <CardTitle>⚙️ Sync Settings</CardTitle>
          <CardDescription>Configure how orphaned products are handled during sync</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="flex items-center space-x-2">
            <Checkbox
              id="auto-draft"
              checked={autoDraftOrphaned}
              onCheckedChange={(checked) => setAutoDraftOrphaned(checked === true)}
            />
            <Label
              htmlFor="auto-draft"
              className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
            >
              Automatically set discontinued products to draft
            </Label>
          </div>
          <p className="text-xs text-muted-foreground mt-2 ml-6">
            When enabled, products that exist in Shopify but not in Roam will be set to draft status during sync.
          </p>
        </CardContent>
      </Card>
      
      {/* NEW: Analysis Results Card */}
      {syncStep === 'ready' && analysisResults && (
        <Card className="p-6 mb-6 border-blue-200 bg-blue-50/50">
          <CardHeader className="p-0 mb-4">
            <CardTitle>📊 Analysis Results - {analysisResults.total} Products</CardTitle>
            <CardDescription>Review changes and select products to sync</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
              <div className="p-3 bg-green-50 border border-green-200 rounded-lg">
                <div className="text-2xl font-bold text-green-600">{analysisResults.toCreate}</div>
                <div className="text-xs text-muted-foreground">New Products</div>
              </div>
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg">
                <div className="text-2xl font-bold text-blue-600">{analysisResults.toUpdate}</div>
                <div className="text-xs text-muted-foreground">Updates Needed</div>
              </div>
              <div className="p-3 bg-gray-50 border border-gray-200 rounded-lg">
                <div className="text-2xl font-bold text-gray-600">{analysisResults.unchanged}</div>
                <div className="text-xs text-muted-foreground">Unchanged</div>
              </div>
              <div className="p-3 bg-purple-50 border border-purple-200 rounded-lg">
                <div className="text-2xl font-bold text-purple-600">{analysisResults.imageUploadNeeded}</div>
                <div className="text-xs text-muted-foreground">Need Images</div>
              </div>
            </div>
            
            <div className="flex gap-2 mb-4">
              <Button 
                size="sm"
                variant="outline"
                onClick={() => {
                  const allIds = analysisResults.products.map(p => p.id);
                  setSelectedProducts(new Set(allIds));
                }}
              >
                Select All
              </Button>
              <Button 
                size="sm"
                variant="outline"
                onClick={() => setSelectedProducts(new Set())}
              >
                Deselect All
              </Button>
              <Button 
                size="sm"
                variant="outline"
                onClick={() => {
                  const newOnly = analysisResults.products.filter(p => p.action === 'create').map(p => p.id);
                  setSelectedProducts(new Set(newOnly));
                }}
              >
                Select New Only ({analysisResults.toCreate})
              </Button>
              <Button 
                size="sm"
                variant="outline"
                onClick={() => {
                  const updatesOnly = analysisResults.products.filter(p => p.action === 'update').map(p => p.id);
                  setSelectedProducts(new Set(updatesOnly));
                }}
              >
                Select Updates Only ({analysisResults.toUpdate})
              </Button>
            </div>
            
            {/* Filter & Search Controls */}
            <div className="space-y-4 mb-6">
              <Tabs value={filter} onValueChange={(v) => { setFilter(v as typeof filter); setCurrentPage(1); }}>
                <TabsList>
                  <TabsTrigger value="all">All ({analysisResults.total})</TabsTrigger>
                  <TabsTrigger value="create">New ({analysisResults.toCreate})</TabsTrigger>
                  <TabsTrigger value="update">Update ({analysisResults.toUpdate})</TabsTrigger>
                  <TabsTrigger value="unchanged">Unchanged ({analysisResults.unchanged})</TabsTrigger>
                  <TabsTrigger value="price">Price Changes</TabsTrigger>
                  <TabsTrigger value="metafield">Metafield Changes</TabsTrigger>
                  <TabsTrigger value="images">Need Images</TabsTrigger>
                </TabsList>
              </Tabs>

              <Input 
                placeholder="Search by title or SKU..."
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                className="max-w-md"
              />
            </div>

            {/* Filtered & Paginated Products Table */}
            {(() => {
              // Filter products based on current filter and search
              const filteredProducts = analysisResults.products.filter(p => {
                // Apply filter
                if (filter === 'create' && p.action !== 'create') return false;
                if (filter === 'update' && p.action !== 'update') return false;
                if (filter === 'unchanged' && p.action !== 'unchanged') return false;
                if (filter === 'price' && !p.changes?.price) return false;
                if (filter === 'metafield' && !p.changes?.metafields?.length) return false;
                if (filter === 'images' && !p.needsImageUpload) return false;
                
                // Apply search
                if (searchQuery) {
                  const q = searchQuery.toLowerCase();
                  if (!p.title.toLowerCase().includes(q) && !p.sku.toLowerCase().includes(q)) {
                    return false;
                  }
                }
                return true;
              });

              // Paginate
              const totalPages = Math.ceil(filteredProducts.length / pageSize);
              const paginatedProducts = filteredProducts.slice(
                (currentPage - 1) * pageSize, 
                currentPage * pageSize
              );

              return (
                <>
                  <div className="border rounded-lg overflow-hidden mb-4">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-12">
                            <Checkbox 
                              checked={paginatedProducts.length > 0 && paginatedProducts.every(p => selectedProducts.has(p.id))}
                              onCheckedChange={(checked) => {
                                const newSet = new Set(selectedProducts);
                                paginatedProducts.forEach(p => checked ? newSet.add(p.id) : newSet.delete(p.id));
                                setSelectedProducts(newSet);
                              }}
                            />
                          </TableHead>
                          <TableHead>Product</TableHead>
                          <TableHead>SKU</TableHead>
                          <TableHead>Action</TableHead>
                          <TableHead>Changes</TableHead>
                          <TableHead>Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {paginatedProducts.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                              No products match your filters
                            </TableCell>
                          </TableRow>
                        ) : (
                          paginatedProducts.map(product => (
                            <TableRow key={product.id}>
                              <TableCell>
                                <Checkbox 
                                  checked={selectedProducts.has(product.id)}
                                  onCheckedChange={(checked) => {
                                    const newSet = new Set(selectedProducts);
                                    checked ? newSet.add(product.id) : newSet.delete(product.id);
                                    setSelectedProducts(newSet);
                                  }}
                                />
                              </TableCell>
                              <TableCell className="font-medium">{product.title}</TableCell>
                              <TableCell className="text-xs text-muted-foreground">{product.sku}</TableCell>
                              <TableCell>
                                <Badge variant={
                                  product.action === 'create' ? 'default' : 
                                  product.action === 'update' ? 'secondary' : 'outline'
                                }>
                                  {product.action}
                                </Badge>
                              </TableCell>
                              <TableCell>
                                <div className="flex flex-wrap gap-1">
                                  {product.changes?.price && (
                                    <Badge variant="outline" className="text-xs">
                                      💰 ${product.changes.price.current} → ${product.changes.price.new}
                                    </Badge>
                                  )}
                                  {product.changes?.metafields && product.changes.metafields.length > 0 && (
                                    <Badge variant="outline" className="text-xs">
                                      📝 {product.changes.metafields.length} metafields
                                    </Badge>
                                  )}
                                  {product.needsImageUpload && (
                                    <Badge variant="outline" className="text-xs">🖼️ Image needed</Badge>
                                  )}
                                  {product.needsVariantFix && (
                                    <Badge variant="outline" className="text-xs">⚙️ Variant fix</Badge>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell>
                                {!product.status && <span className="text-muted-foreground text-xs">—</span>}
                                {product.status === 'pending' && (
                                  <Badge variant="outline" className="text-xs">⏳ Pending</Badge>
                                )}
                                {product.status === 'syncing' && (
                                  <div className="flex items-center gap-1">
                                    <Loader2 className="w-3 h-3 animate-spin text-blue-500" />
                                    <span className="text-xs text-blue-500">Syncing</span>
                                  </div>
                                )}
                                {product.status === 'completed' && (
                                  <div className="flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3 text-green-500" />
                                    <span className="text-xs text-green-500">Done</span>
                                  </div>
                                )}
                                {product.status === 'failed' && (
                                  <div className="flex items-center gap-1">
                                    <XCircle className="w-3 h-3 text-red-500" />
                                    <span className="text-xs text-red-500" title={product.errorMessage}>Failed</span>
                                  </div>
                                )}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Pagination Controls */}
                  <div className="flex items-center justify-between">
                    <div className="text-sm text-muted-foreground">
                      {filteredProducts.length === 0 ? (
                        'No products'
                      ) : (
                        <>
                          Showing {((currentPage - 1) * pageSize) + 1}-{Math.min(currentPage * pageSize, filteredProducts.length)} of {filteredProducts.length}
                          {' '}({selectedProducts.size} selected)
                        </>
                      )}
                    </div>
                    {totalPages > 1 && (
                      <div className="flex gap-2">
                        <Button 
                          variant="outline" 
                          size="sm"
                          disabled={currentPage === 1}
                          onClick={() => setCurrentPage(p => p - 1)}
                        >
                          Previous
                        </Button>
                        <span className="px-3 py-1 text-sm">Page {currentPage} of {totalPages}</span>
                        <Button 
                          variant="outline" 
                          size="sm"
                          disabled={currentPage >= totalPages}
                          onClick={() => setCurrentPage(p => p + 1)}
                        >
                          Next
                        </Button>
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
          </CardContent>
        </Card>
      )}
      
      <Card className="p-6 border-green-200 bg-green-50/50">
        <div className="space-y-4">
          <h2 className="text-lg font-semibold mb-2">🚀 Full Product Sync (Optimized for 1000+ Products)</h2>
          <p className="text-sm text-muted-foreground">
            Complete synchronization with smart change detection: Only updates what changed, skips unchanged products, 
            and processes in parallel batches. Uses retail pricing from Roam. Auto-batches in groups of 50 to prevent timeouts.
          </p>
          
          {syncAnalysis.toCreate > 0 || syncAnalysis.toUpdate > 0 || syncAnalysis.unchanged > 0 ? (
            <div className="p-3 bg-blue-50 rounded-lg text-sm space-y-1">
              <div className="font-medium mb-1">Pre-Sync Analysis:</div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>• Will Create: <span className="font-semibold">{syncAnalysis.toCreate}</span> products</div>
                <div>• Will Update: <span className="font-semibold">{syncAnalysis.toUpdate}</span> products</div>
                <div>• Unchanged: <span className="font-semibold">{syncAnalysis.unchanged}</span> (will skip)</div>
                <div>• Need Images: <span className="font-semibold">{syncAnalysis.toImageUpload}</span> products</div>
              </div>
            </div>
          ) : null}
          
          <div className="flex flex-wrap gap-4">
            {/* NEW 2-STEP SYNC BUTTONS */}
            {syncStep === 'idle' && (
              <Button 
                onClick={loadAndAnalyze} 
                disabled={isSyncing}
                className="bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700"
              >
                <Eye className="w-4 h-4 mr-2" />
                Load & Analyze Products
              </Button>
            )}
            
            {syncStep === 'ready' && analysisResults && (
              <>
                <Button onClick={loadAndAnalyze} variant="outline">
                  <RefreshCw className="w-4 h-4 mr-2" />
                  Re-Analyze
                </Button>
                
                <Button 
                  onClick={applySync} 
                  disabled={selectedProducts.size === 0 || isSyncing}
                  className="bg-gradient-to-r from-green-600 to-emerald-600"
                >
                  {isSyncing ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Syncing {syncProgress.current}/{syncProgress.total}...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 mr-2" />
                      Apply Sync ({selectedProducts.size} selected)
                    </>
                  )}
                </Button>
                
                {isSyncing && !isPaused && (
                  <Button 
                    onClick={() => setPauseRequested(true)}
                    variant="outline"
                    className="border-orange-500 text-orange-600"
                  >
                    ⏸️ Pause
                  </Button>
                )}
                
                {isPaused && (
                  <>
                    <Button 
                      onClick={resumeSync}
                      variant="outline"
                      className="border-green-500 text-green-600 animate-pulse"
                    >
                      ▶️ Resume
                    </Button>
                    <Button 
                      onClick={() => {
                        setIsPaused(false);
                        setIsSyncing(false);
                        setSyncStep('ready');
                      }}
                      variant="outline"
                      className="border-red-500 text-red-600"
                    >
                      ⏹️ Cancel
                    </Button>
                  </>
                )}
              </>
            )}
            
            <Separator orientation="vertical" className="h-10" />
            
            {/* EXISTING SYNC BUTTONS */}
            <Button onClick={loadRoamProducts} disabled={isSyncing} variant="outline">
              <RefreshCw className="w-4 h-4 mr-2" />
              Load Products from Roam
              {jsonData.length > 0 && (
                <span className="ml-2 text-xs bg-green-500/10 text-green-600 px-2 py-0.5 rounded">
                  {jsonData.length} loaded
                </span>
              )}
            </Button>
            
            <Button 
              onClick={testSync} 
              disabled={isSyncing || isPublishing}
              variant="outline"
              className="border-yellow-500 text-yellow-600 hover:bg-yellow-50"
            >
              {isSyncing && isTestMode ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  🧪 Test: Phase {syncProgress.phase}/6...
                </>
              ) : (
                <>
                  🧪 Test Sync (10 products only)
                </>
              )}
            </Button>
            
            <Button 
              onClick={publishAllProducts} 
              disabled={isSyncing || isPublishing}
              variant="default"
              className="bg-green-600 hover:bg-green-700"
            >
              {isPublishing ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Publishing...
                </>
              ) : (
                <>
                  📢 Publish All to Online Store
                </>
              )}
            </Button>
            
            <Button 
              onClick={cleanupDuplicates} 
              disabled={isSyncing || isPublishing}
              variant="destructive"
            >
              {isSyncing ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Cleaning up...
                </>
              ) : (
                <>
                  🧹 Clean Up Duplicates
                </>
              )}
            </Button>
            
            <Button 
              onClick={setAllProductsNoShipping} 
              disabled={isSyncing || isPublishing || isSettingNoShipping}
              variant="outline"
              className="border-purple-500 text-purple-600 hover:bg-purple-50"
            >
              {isSettingNoShipping ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Setting No Shipping...
                </>
              ) : (
                <>
                  📦 Set All: No Shipping Required
                </>
              )}
            </Button>
          </div>
          
          {isTestMode && (
            <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
              <div className="flex items-center gap-2 text-yellow-800 font-semibold">
                ⚠️ TEST MODE ACTIVE
              </div>
              <p className="text-sm text-yellow-700 mt-1">
                Only processing first 10 products. Review results before running full sync.
              </p>
            </div>
          )}
          
          {isSyncing && syncProgress.phase > 0 && (
            <div className="space-y-2 mt-4 p-4 bg-background rounded-lg border">
              {currentBatchOffset > 0 && !isTestMode && (
                <div className="text-sm font-medium text-blue-600 mb-2">
                  📦 Batch Mode: Processing products {currentBatchOffset + 1}-{Math.min(currentBatchOffset + 50, totalProductCount)} of {totalProductCount}
                </div>
              )}
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">Phase {syncProgress.phase}/5: {syncProgress.phaseName}</span>
                {syncProgress.total > 0 && (
                  <span className="text-muted-foreground">
                    {syncProgress.current}/{syncProgress.total}
                  </span>
                )}
              </div>
              <Progress value={(syncProgress.current / syncProgress.total) * 100} />
              {syncProgress.itemsPerSecond > 0 && (
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>{syncProgress.itemsPerSecond.toFixed(1)} items/s</span>
                  <span>ETA: {Math.ceil(syncProgress.estimatedTimeRemaining)}s</span>
                </div>
              )}
            </div>
          )}

          {products.length > 0 && !isSyncing && (
            <div className="mt-4 p-3 bg-background rounded-lg border text-sm">
              <div className="font-medium mb-2">Last Sync Results:</div>
              <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                <div>• Total: {products.length}</div>
                <div>• Created: {products.filter(p => p.status === 'created').length}</div>
                <div>• Updated: {products.filter(p => p.status === 'updated').length}</div>
                <div>• Unchanged: {products.filter(p => p.status === 'unchanged').length}</div>
                <div>• Errors: {products.filter(p => p.status === 'error').length}</div>
              </div>
            </div>
          )}

          {noShippingResults && !isSettingNoShipping && (
            <div className="mt-4 p-3 bg-purple-50 rounded-lg border border-purple-200 text-sm">
              <div className="font-medium mb-2 text-purple-800">No Shipping Update Results:</div>
              <div className="grid grid-cols-3 gap-2 text-xs text-purple-700">
                <div>✅ Updated: {noShippingResults.updated}</div>
                <div>⏭️ Already Correct: {noShippingResults.skipped}</div>
                <div>❌ Errors: {noShippingResults.errors.length}</div>
              </div>
              {noShippingResults.errors.length > 0 && (
                <div className="mt-2 text-xs text-red-600">
                  <div className="font-medium mb-1">Errors:</div>
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {noShippingResults.errors.slice(0, 5).map((err, i) => (
                      <div key={i} className="pl-2">• {err}</div>
                    ))}
                    {noShippingResults.errors.length > 5 && (
                      <div className="pl-2 font-semibold">• ... and {noShippingResults.errors.length - 5} more errors</div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* Shopify Fulfillment Management */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wrench className="w-5 h-5" />
            Shopify Fulfillment Management
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Repair orders that are completed but not fulfilled in Shopify. This will update the Shopify order note with eSIM data and create the fulfillment.
          </p>
          
          <Button 
            onClick={loadUnfulfilledOrders} 
            disabled={isLoadingUnfulfilled}
            variant="outline"
          >
            {isLoadingUnfulfilled && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Load Unfulfilled Orders
          </Button>

          {unfulfilledOrders.length > 0 && (
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Order ID</TableHead>
                    <TableHead>Customer Email</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead>Shopify Order</TableHead>
                    <TableHead>Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {unfulfilledOrders.map(order => (
                    <TableRow key={order.id}>
                      <TableCell className="font-mono text-xs">
                        {order.id.slice(0, 8)}...
                      </TableCell>
                      <TableCell>{order.customer_email}</TableCell>
                      <TableCell>
                        {new Date(order.created_at).toLocaleDateString()}
                      </TableCell>
                      <TableCell>
                        {order.shopify_order_id ? (
                          <span className="text-xs font-mono">#{order.shopify_order_number || order.shopify_order_id}</span>
                        ) : (
                          <span className="text-xs text-muted-foreground">No Shopify ID</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Button
                          size="sm"
                          onClick={() => repairOrderFulfillment(order.id)}
                          disabled={!order.shopify_order_id || isRepairingOrder === order.id}
                        >
                          {isRepairingOrder === order.id ? (
                            <>
                              <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                              Repairing...
                            </>
                          ) : (
                            <>
                              <Wrench className="w-3 h-3 mr-1" />
                              Fix Fulfillment
                            </>
                          )}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {unfulfilledOrders.length === 0 && !isLoadingUnfulfilled && (
            <p className="text-sm text-muted-foreground text-center py-4">
              No unfulfilled orders found. All completed orders are fulfilled! ✅
            </p>
          )}
        </CardContent>
      </Card>

      <div className="space-y-2">
        {products.map(product => (
          <Card key={product.id} className="p-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-medium">{product.title}</h3>
                  {product.isNewProduct && (
                    <span className="text-xs bg-blue-500/10 text-blue-600 px-2 py-0.5 rounded">🆕 Created</span>
                  )}
                  {product.matchedJson && !product.isNewProduct && (
                    <span className="text-xs bg-green-500/10 text-green-600 px-2 py-0.5 rounded">✓ Updated</span>
                  )}
                  {!product.matchedJson && (
                    <span className="text-xs bg-red-500/10 text-red-600 px-2 py-0.5 rounded">✗ No Match</span>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">SKU: {product.sku}</p>
                
                {product.matchedJson && (
                  <details className="mt-2 text-xs text-muted-foreground">
                    <summary className="cursor-pointer hover:text-foreground">Preview 8 metafields</summary>
                    <ul className="mt-2 space-y-1 pl-4">
                      <li>• region_codes: {product.matchedJson.region}</li>
                      <li>• data_display: {product.matchedJson.dataBytes >= 1073741824 
                        ? `${(product.matchedJson.dataBytes / 1073741824).toFixed(0)}GB`
                        : `${(product.matchedJson.dataBytes / 1048576).toFixed(0)}MB`}</li>
                      <li>• duration_display: {product.matchedJson.duration.amount} {
                        product.matchedJson.duration.unit === 'DAY' ? 'Day' : 'Month'
                      }{product.matchedJson.duration.amount > 1 ? 's' : ''}</li>
                      <li>• network_coverage: {product.matchedJson.locationNetworkList.length} locations</li>
                    </ul>
                  </details>
                )}
                
                {product.error && (
                  <p className="text-sm text-destructive mt-1">{product.error}</p>
                )}
              </div>
              
              <div className="flex items-center gap-2">
                {product.status === 'pending' && (
                  <span className="text-muted-foreground text-sm">Pending</span>
                )}
                {product.status === 'processing' && (
                  <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
                )}
                {product.status === 'success' && (
                  <CheckCircle2 className="w-5 h-5 text-green-500" />
                )}
                {product.status === 'created' && (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-blue-500" />
                    <span className="text-sm text-blue-600">Created</span>
                  </>
                )}
                {product.status === 'updated' && (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-green-500" />
                    <span className="text-sm text-green-600">Updated</span>
                  </>
                )}
                {product.status === 'unchanged' && (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-gray-400" />
                    <span className="text-sm text-muted-foreground">Unchanged</span>
                  </>
                )}
                {product.status === 'error' && (
                  <XCircle className="w-5 h-5 text-red-500" />
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
    </>
  );
}
