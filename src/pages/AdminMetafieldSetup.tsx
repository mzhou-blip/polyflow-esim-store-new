import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { CheckCircle2, XCircle, Loader2, RefreshCw, FileJson } from 'lucide-react';
import { toast } from 'sonner';

import { supabase } from '@/integrations/supabase/client';

interface JsonProduct {
  code: string;
  name: string;
  price: number;
  currency: string;
  dataBytes: number;
  duration: {
    amount: number;
    unit: string;
  };
  region: string;
  speed: null;
  networkType: null;
  activationMethod: null;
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
  status: 'pending' | 'processing' | 'success' | 'error';
  error?: string;
  matchedJson?: JsonProduct;
}

export default function AdminMetafieldSetup() {
  const [jsonData, setJsonData] = useState<JsonProduct[]>([]);
  const [products, setProducts] = useState<ProductUpdate[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isSettingUpStorefront, setIsSettingUpStorefront] = useState(false);
  const [storefrontSetup, setStorefrontSetup] = useState(false);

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

  const loadJsonData = async () => {
    try {
      toast.info('Loading JSON file...');
      const response = await fetch('/Omnisolu_travel_plans_2025-10-30.json');
      if (!response.ok) throw new Error('Failed to fetch JSON file');
      const data = await response.json();
      setJsonData(data);
      toast.success(`Loaded ${data.length} products from JSON`);
    } catch (error) {
      toast.error('Failed to load JSON file');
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

  const updateProductMetafields = async (product: ProductUpdate) => {
    if (!product.matchedJson) {
      throw new Error('No JSON data matched for this product');
    }

    const metafields = generateMetafieldsFromJson(product.matchedJson);

    const { data, error } = await supabase.functions.invoke('shopify-update-metafields', {
      body: { productId: product.id, metafields }
    });

    if (error) throw error;
    if (data?.error) throw new Error(data.error);

    return data;
  };

  const processAllProducts = async () => {
    const productsToProcess = products.filter(p => p.matchedJson);
    
    if (productsToProcess.length === 0) {
      toast.error('No products matched with JSON data');
      return;
    }

    setIsProcessing(true);
    setProgress(0);

    for (let i = 0; i < productsToProcess.length; i++) {
      const product = productsToProcess[i];
      
      setProducts(prev => prev.map(p => 
        p.id === product.id ? { ...p, status: 'processing' } : p
      ));

      try {
        await updateProductMetafields(product);
        
        setProducts(prev => prev.map(p => 
          p.id === product.id ? { ...p, status: 'success' } : p
        ));
      } catch (error) {
        setProducts(prev => prev.map(p => 
          p.id === product.id ? { 
            ...p, 
            status: 'error',
            error: error instanceof Error ? error.message : 'Unknown error'
          } : p
        ));
      }

      setProgress(((i + 1) / productsToProcess.length) * 100);
      
      // Rate limit: wait 500ms between updates
      await new Promise(resolve => setTimeout(resolve, 500));
    }

    setIsProcessing(false);
    toast.success(`Metafield setup complete! Updated ${productsToProcess.length} products.`);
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
        </div>
      </Card>
      
      <Card className="p-6 mb-6">
        <div className="space-y-4">
          <h2 className="text-lg font-semibold mb-2">Steps 1-3: Update Product Metafields</h2>
          <p className="text-sm text-muted-foreground">
            This utility syncs product data from JSON file to Shopify metafields. It creates 8 metafields per product including product code, region, data size, duration, and network coverage.
          </p>
          
          <div className="flex flex-wrap gap-4">
            <Button onClick={loadJsonData} disabled={isProcessing} variant="outline">
              <FileJson className="w-4 h-4 mr-2" />
              Load JSON File
              {jsonData.length > 0 && (
                <span className="ml-2 text-xs bg-green-500/10 text-green-600 px-2 py-0.5 rounded">
                  {jsonData.length} loaded
                </span>
              )}
            </Button>

            <Button onClick={fetchProducts} disabled={isProcessing || jsonData.length === 0}>
              <RefreshCw className="w-4 h-4 mr-2" />
              Load Shopify Products
              {products.length > 0 && (
                <span className="ml-2 text-xs bg-blue-500/10 text-blue-600 px-2 py-0.5 rounded">
                  {products.filter(p => p.matchedJson).length}/{products.length} matched
                </span>
              )}
            </Button>
            
            <Button 
              onClick={processAllProducts} 
              disabled={products.length === 0 || isProcessing || products.filter(p => p.matchedJson).length === 0}
              variant="default"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Processing...
                </>
              ) : (
                'Update All Metafields'
              )}
            </Button>
          </div>
          
          {isProcessing && (
            <div className="space-y-2">
              <Progress value={progress} />
              <p className="text-sm text-muted-foreground">
                {Math.round(progress)}% complete
              </p>
            </div>
          )}
        </div>
      </Card>

      <div className="space-y-2">
        {products.map(product => (
          <Card key={product.id} className="p-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-medium">{product.title}</h3>
                  {product.matchedJson ? (
                    <span className="text-xs bg-green-500/10 text-green-600 px-2 py-0.5 rounded">✓ Matched</span>
                  ) : (
                    <span className="text-xs bg-red-500/10 text-red-600 px-2 py-0.5 rounded">✗ Not in JSON</span>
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
