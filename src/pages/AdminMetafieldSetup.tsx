import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { CheckCircle2, XCircle, Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { parseSKU, formatDataDisplay, formatDurationDisplay, getRegionFlags, getNetworkCoverageStub } from '@/lib/skuParser';
import { supabase } from '@/integrations/supabase/client';

interface ProductUpdate {
  id: string;
  title: string;
  sku: string;
  status: 'pending' | 'processing' | 'success' | 'error';
  error?: string;
}

export default function AdminMetafieldSetup() {
  const [products, setProducts] = useState<ProductUpdate[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);

  const fetchProducts = async () => {
    try {
      toast.info('Loading products from Shopify...');
      
      // Use the Shopify list products tool via edge function
      const { data, error } = await supabase.functions.invoke('shopify-list-products', {
        body: { limit: 250 }
      });

      if (error) throw error;
      
      const productList: ProductUpdate[] = data.products.map((p: any) => ({
        id: p.node.id.replace('gid://shopify/Product/', ''),
        title: p.node.title,
        sku: p.node.variants?.edges?.[0]?.node?.sku || '',
        status: 'pending' as const
      })).filter((p: ProductUpdate) => p.sku); // Only include products with SKUs
      
      setProducts(productList);
      toast.success(`Loaded ${productList.length} products`);
    } catch (error) {
      toast.error('Failed to load products');
      console.error(error);
    }
  };

  const updateProductMetafields = async (product: ProductUpdate) => {
    const parsed = parseSKU(product.sku);
    
    if (!parsed) {
      throw new Error(`Cannot parse SKU: ${product.sku}`);
    }

    // Prepare metafield data
    const metafields = [
      { namespace: 'roam', key: 'product_code', value: product.sku, type: 'single_line_text_field' },
      { namespace: 'roam', key: 'region_codes', value: parsed.regionCode, type: 'single_line_text_field' },
      { namespace: 'roam', key: 'data_bytes', value: parsed.dataBytes.toString(), type: 'number_integer' },
      { namespace: 'roam', key: 'data_display', value: formatDataDisplay(parsed.dataAmount, parsed.dataUnit), type: 'single_line_text_field' },
      { namespace: 'roam', key: 'duration_amount', value: parsed.durationAmount.toString(), type: 'number_integer' },
      { namespace: 'roam', key: 'duration_unit', value: parsed.durationUnit, type: 'single_line_text_field' },
      { namespace: 'roam', key: 'duration_display', value: formatDurationDisplay(parsed.durationAmount, parsed.durationUnit), type: 'single_line_text_field' },
      { namespace: 'roam', key: 'network_type', value: '4G/5G', type: 'single_line_text_field' },
      { namespace: 'roam', key: 'activation_method', value: 'Automatic', type: 'single_line_text_field' },
      { namespace: 'roam', key: 'network_coverage', value: getNetworkCoverageStub(parsed.regionCode), type: 'json' }
    ];

    const flagUrl = getRegionFlags(parsed.regionCode);
    if (flagUrl) {
      metafields.push({ namespace: 'roam', key: 'location_flags', value: flagUrl, type: 'single_line_text_field' });
    }

    // Update product using edge function
    const { data, error } = await supabase.functions.invoke('shopify-update-metafields', {
      body: { productId: product.id, metafields }
    });

    if (error) throw error;
    if (data?.error) throw new Error(data.error);

    return data;
  };

  const processAllProducts = async () => {
    setIsProcessing(true);
    setProgress(0);

    for (let i = 0; i < products.length; i++) {
      const product = products[i];
      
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

      setProgress(((i + 1) / products.length) * 100);
      
      // Rate limit: wait 500ms between updates
      await new Promise(resolve => setTimeout(resolve, 500));
    }

    setIsProcessing(false);
    toast.success('Metafield setup complete!');
  };

  return (
    <div className="container mx-auto py-8 px-4 max-w-4xl">
      <h1 className="text-3xl font-bold mb-6">Shopify Metafield Setup</h1>
      
      <Card className="p-6 mb-6">
        <div className="space-y-4">
          <p className="text-muted-foreground">
            This utility will populate metafields for all Shopify products using their SKUs.
            Each product will get: region codes, data amounts, durations, and default network settings.
          </p>
          
          <div className="flex gap-4">
            <Button onClick={fetchProducts} disabled={isProcessing}>
              <RefreshCw className="w-4 h-4 mr-2" />
              Load Products
            </Button>
            
            <Button 
              onClick={processAllProducts} 
              disabled={products.length === 0 || isProcessing}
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
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <h3 className="font-medium">{product.title}</h3>
                <p className="text-sm text-muted-foreground">SKU: {product.sku}</p>
                {product.error && (
                  <p className="text-sm text-destructive mt-1">{product.error}</p>
                )}
              </div>
              
              <div className="flex items-center gap-2">
                {product.status === 'pending' && (
                  <span className="text-muted-foreground">Pending</span>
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
