import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CheckCircle2, XCircle, Loader2, RefreshCw, FileJson, AlertTriangle, Eye, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { storefrontApiRequest, PRODUCTS_QUERY } from '@/lib/shopify';
import { generateProductImageUrl } from '@/lib/productDataUtils';
import { supabase } from '@/integrations/supabase/client';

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
  status: 'pending' | 'processing' | 'success' | 'error' | 'created';
  error?: string;
  matchedJson?: JsonProduct;
  isNewProduct?: boolean; // Flag for newly created products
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
  
  // Full sync states
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState({ 
    phase: 0, 
    phaseName: '', 
    current: 0, 
    total: 0 
  });
  
  // Unfulfilled orders states
  const [unfulfilledOrders, setUnfulfilledOrders] = useState<any[]>([]);
  const [isLoadingUnfulfilled, setIsLoadingUnfulfilled] = useState(false);
  const [isRepairingOrder, setIsRepairingOrder] = useState<string | null>(null);
  
  // Order metafield definitions states
  const [isCreatingOrderMetafields, setIsCreatingOrderMetafields] = useState(false);
  const [orderMetafieldsCreated, setOrderMetafieldsCreated] = useState(false);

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

  const fullSync = async () => {
    setIsSyncing(true);
    setSyncProgress({ phase: 1, phaseName: 'Loading Roam Products', current: 0, total: 5 });
    
    try {
      // Phase 1: Load Roam Products
      console.log('Phase 1: Loading products from Roam API...');
      await loadRoamProducts();
      await new Promise(resolve => setTimeout(resolve, 1000)); // Wait for state update
      
      if (jsonData.length === 0) {
        throw new Error('No products loaded from Roam API');
      }
      
      setSyncProgress({ phase: 2, phaseName: 'Matching Products', current: 0, total: 5 });
      
      // Phase 2: Load Shopify Products & Match
      console.log('Phase 2: Fetching Shopify products...');
      const { data: shopifyData, error: shopifyError } = await supabase.functions.invoke('shopify-list-products', {
        body: { limit: 250 }
      });
      
      if (shopifyError) throw shopifyError;
      
      const existingProducts = new Map<string, any>();
      shopifyData.products.forEach((p: any) => {
        const sku = p.node.variants?.edges?.[0]?.node?.sku || '';
        if (sku) {
          existingProducts.set(sku, {
            id: p.node.id.replace('gid://shopify/Product/', ''),
            title: p.node.title,
            sku
          });
        }
      });
      
      // Identify missing products
      const missingProducts = jsonData.filter(jp => !existingProducts.has(jp.code));
      const existingMatched = jsonData.filter(jp => existingProducts.has(jp.code));
      
      console.log(`📊 Found ${existingMatched.length} existing, ${missingProducts.length} missing products`);
      
      const allProductsForUpdate: ProductUpdate[] = [];
      
      // Phase 3: Create Missing Products
      if (missingProducts.length > 0) {
        setSyncProgress({ phase: 3, phaseName: 'Creating Missing Products', current: 0, total: missingProducts.length });
        console.log(`Phase 3: Creating ${missingProducts.length} missing products...`);
        
        for (let i = 0; i < missingProducts.length; i++) {
          const jsonProduct = missingProducts[i];
          
          try {
            const metafields = generateMetafieldsFromJson(jsonProduct);
            const tags = generateTagsFromJson(jsonProduct);
            const price = (jsonProduct.retailPrice / 100).toFixed(2);
            
            console.log(`Creating product: ${jsonProduct.name} (${jsonProduct.code}) - $${price}`);
            
            const { data, error } = await supabase.functions.invoke('shopify-create-product', {
              body: {
                title: jsonProduct.name,
                sku: jsonProduct.code,
                price,
                metafields,
                tags
              }
            });
            
            if (error) throw error;
            if (!data.success) throw new Error(data.error);
            
            allProductsForUpdate.push({
              id: data.data.productId,
              title: jsonProduct.name,
              sku: jsonProduct.code,
              status: 'created',
              matchedJson: jsonProduct,
              isNewProduct: true
            });
            
            console.log(`✅ Created: ${jsonProduct.name}`);
            
          } catch (error) {
            console.error(`❌ Failed to create ${jsonProduct.name}:`, error);
            allProductsForUpdate.push({
              id: `error-${i}`,
              title: jsonProduct.name,
              sku: jsonProduct.code,
              status: 'error',
              error: error instanceof Error ? error.message : 'Creation failed',
              matchedJson: jsonProduct
            });
          }
          
          setSyncProgress({ 
            phase: 3, 
            phaseName: 'Creating Missing Products', 
            current: i + 1, 
            total: missingProducts.length 
          });
          
          // Rate limiting
          await new Promise(resolve => setTimeout(resolve, 500));
        }
      } else {
        console.log('Phase 3: No missing products to create');
      }
      
      // Add existing products to update list
      existingMatched.forEach(jp => {
        const existing = existingProducts.get(jp.code);
        allProductsForUpdate.push({
          ...existing,
          status: 'pending' as const,
          matchedJson: jp
        });
      });
      
      setProducts(allProductsForUpdate);
      
      // Phase 4: Update All Products (Metafields)
      setSyncProgress({ phase: 4, phaseName: 'Updating Metafields', current: 0, total: allProductsForUpdate.length });
      console.log(`Phase 4: Updating metafields for ${allProductsForUpdate.length} products...`);
      
      for (let i = 0; i < allProductsForUpdate.length; i++) {
        const product = allProductsForUpdate[i];
        
        if (product.status === 'error') continue; // Skip products that failed creation
        
        try {
          await updateProductMetafields(product);
          allProductsForUpdate[i].status = 'success';
          console.log(`✅ Updated metafields: ${product.title}`);
        } catch (error) {
          console.error(`❌ Failed to update ${product.title}:`, error);
          allProductsForUpdate[i].status = 'error';
          allProductsForUpdate[i].error = error instanceof Error ? error.message : 'Update failed';
        }
        
        setSyncProgress({ 
          phase: 4, 
          phaseName: 'Updating Metafields', 
          current: i + 1, 
          total: allProductsForUpdate.length 
        });
        
        // Rate limiting
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      
      setProducts([...allProductsForUpdate]);
      
      // Phase 5: Upload Images
      const productsWithSuccess = allProductsForUpdate.filter(p => p.status === 'success' && p.matchedJson);
      
      if (productsWithSuccess.length > 0) {
        setSyncProgress({ phase: 5, phaseName: 'Uploading Images', current: 0, total: productsWithSuccess.length });
        console.log(`Phase 5: Uploading images for ${productsWithSuccess.length} products...`);
        
        for (let i = 0; i < productsWithSuccess.length; i++) {
          const product = productsWithSuccess[i];
          const imageUrl = generateProductImageUrl(product.matchedJson!);
          
          try {
            const { data, error } = await supabase.functions.invoke('shopify-upload-product-image', {
              body: {
                productId: product.id,
                imageUrl,
                altText: product.title
              }
            });
            
            if (error) throw error;
            if (!data.success) throw new Error(data.error);
            
            console.log(`✅ Uploaded image: ${product.title}`);
          } catch (error) {
            console.error(`❌ Failed to upload image for ${product.title}:`, error);
          }
          
          setSyncProgress({ 
            phase: 5, 
            phaseName: 'Uploading Images', 
            current: i + 1, 
            total: productsWithSuccess.length 
          });
          
          // Rate limiting
          await new Promise(resolve => setTimeout(resolve, 500));
        }
      } else {
        console.log('Phase 5: No products to upload images for');
      }
      
      // Complete!
      const createdCount = allProductsForUpdate.filter(p => p.isNewProduct && p.status === 'success').length;
      const updatedCount = allProductsForUpdate.filter(p => !p.isNewProduct && p.status === 'success').length;
      const errorCount = allProductsForUpdate.filter(p => p.status === 'error').length;
      
      toast.success('Full Sync Complete!', {
        description: `✓ ${createdCount} created, ${updatedCount} updated, ${errorCount} errors`
      });
      
    } catch (error) {
      toast.error('Sync failed', {
        description: error instanceof Error ? error.message : 'Unknown error'
      });
      console.error('Sync error:', error);
    } finally {
      setIsSyncing(false);
      setSyncProgress({ phase: 0, phaseName: '', current: 0, total: 0 });
    }
  };

  return (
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
      
      <Card className="p-6 mb-6 border-primary/20 bg-primary/5">
        <div className="space-y-4">
          <h2 className="text-lg font-semibold mb-2">🚀 Full Product Sync (Roam → Shopify)</h2>
          <p className="text-sm text-muted-foreground">
            Complete synchronization: Fetches all products from Roam API, creates missing products on Shopify, 
            updates metafields for all products, and uploads product images. Uses retail pricing from Roam.
          </p>
          
          <div className="flex flex-wrap gap-4">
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
              onClick={fullSync} 
              disabled={isSyncing}
              variant="default"
              className="bg-primary"
            >
              {isSyncing ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Syncing...
                </>
              ) : (
                <>
                  🔄 Full Sync (Create + Update + Images)
                </>
              )}
            </Button>
          </div>
          
          {isSyncing && syncProgress.phase > 0 && (
            <div className="space-y-2 mt-4 p-4 bg-background rounded-lg border">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">Phase {syncProgress.phase}/5: {syncProgress.phaseName}</span>
                {syncProgress.total > 0 && (
                  <span className="text-muted-foreground">
                    {syncProgress.current}/{syncProgress.total}
                  </span>
                )}
              </div>
              <Progress value={(syncProgress.phase / 5) * 100} />
              {syncProgress.total > 0 && (
                <Progress 
                  value={(syncProgress.current / syncProgress.total) * 100} 
                  className="h-1"
                />
              )}
            </div>
          )}

          {products.length > 0 && !isSyncing && (
            <div className="mt-4 p-3 bg-background rounded-lg border text-sm">
              <div className="font-medium mb-2">Last Sync Results:</div>
              <div className="space-y-1 text-muted-foreground">
                <div>• Total products: {products.length}</div>
                <div>• Created: {products.filter(p => p.isNewProduct).length}</div>
                <div>• Updated: {products.filter(p => !p.isNewProduct && p.status === 'success').length}</div>
                <div>• Errors: {products.filter(p => p.status === 'error').length}</div>
              </div>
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
                {product.status === 'error' && (
                  <XCircle className="w-5 h-5 text-red-500" />
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
