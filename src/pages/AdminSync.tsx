import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { syncProductMappings, getSyncStatus, type SyncResult } from '@/lib/productSync';
import { Loader2, CheckCircle, AlertCircle, Database, ArrowLeft, Package, Link as LinkIcon } from 'lucide-react';
import { Header } from '@/components/Header';

interface SyncStatusData {
  totalShopifyProducts: number;
  totalRoamProducts: number;
  mappedProducts: number;
  unmappedProducts: number;
}

export default function AdminSync() {
  const navigate = useNavigate();
  const [syncing, setSyncing] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [status, setStatus] = useState<SyncStatusData | null>(null);
  const [result, setResult] = useState<SyncResult | null>(null);
  
  useEffect(() => {
    loadSyncStatus();
  }, []);
  
  const loadSyncStatus = async () => {
    setLoadingStatus(true);
    try {
      const statusData = await getSyncStatus();
      setStatus(statusData);
    } catch (error) {
      console.error('Failed to load sync status:', error);
    } finally {
      setLoadingStatus(false);
    }
  };
  
  const handleSync = async () => {
    setSyncing(true);
    setResult(null);
    
    try {
      const syncResult = await syncProductMappings();
      setResult(syncResult);
      // Reload status after sync
      await loadSyncStatus();
    } catch (error) {
      setResult({ 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown error',
        synced: 0,
        total: 0,
        missing: 0
      });
    } finally {
      setSyncing(false);
    }
  };
  
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="container py-8">
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-3xl font-bold">Product Sync</h1>
              <p className="text-muted-foreground">Sync Roam products with Shopify store</p>
            </div>
          </div>

          {/* Current Status Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Database className="h-5 w-5" />
                Current Sync Status
              </CardTitle>
              <CardDescription>
                Overview of product mappings between Shopify and Roam
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loadingStatus ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                </div>
              ) : status ? (
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Package className="h-4 w-4" />
                      Shopify Products
                    </div>
                    <div className="text-2xl font-bold">{status.totalShopifyProducts}</div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Database className="h-4 w-4" />
                      Roam Products
                    </div>
                    <div className="text-2xl font-bold">{status.totalRoamProducts}</div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <LinkIcon className="h-4 w-4" />
                      Mapped Products
                    </div>
                    <div className="text-2xl font-bold text-green-600">{status.mappedProducts}</div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <AlertCircle className="h-4 w-4" />
                      Unmapped Products
                    </div>
                    <div className="text-2xl font-bold text-orange-600">{status.unmappedProducts}</div>
                  </div>
                </div>
              ) : (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>Failed to load sync status</AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>

          {/* Sync Action Card */}
          <Card>
            <CardHeader>
              <CardTitle>Sync Products</CardTitle>
              <CardDescription>
                Create mappings between your Shopify products and Roam product codes
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Alert>
                <AlertDescription>
                  This will automatically create mappings between your Shopify products 
                  and Roam product codes based on matching product names. Products already 
                  mapped will be updated with the latest data.
                </AlertDescription>
              </Alert>
              
              <Button 
                onClick={handleSync} 
                disabled={syncing || loadingStatus}
                size="lg"
                className="w-full"
              >
                {syncing ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Syncing Products...
                  </>
                ) : (
                  <>
                    <Database className="w-4 h-4 mr-2" />
                    Start Product Sync
                  </>
                )}
              </Button>
              
              {result && (
                <Alert variant={result.success ? 'default' : 'destructive'}>
                  {result.success ? (
                    <>
                      <CheckCircle className="h-4 w-4" />
                      <AlertTitle>Sync Completed Successfully!</AlertTitle>
                      <AlertDescription className="mt-2 space-y-1">
                        <div><strong>Synced:</strong> {result.synced} products</div>
                        <div><strong>Total Roam Products:</strong> {result.total}</div>
                        {result.missing > 0 && (
                          <div><strong>Not Found in Shopify:</strong> {result.missing}</div>
                        )}
                        {result.missing > 0 && (
                          <div className="mt-2 text-sm">
                            <em>Some Roam products don't have matching Shopify products yet. Create them in Shopify to sync.</em>
                          </div>
                        )}
                      </AlertDescription>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="h-4 w-4" />
                      <AlertTitle>Sync Failed</AlertTitle>
                      <AlertDescription>
                        {result.error || 'Unknown error occurred'}
                      </AlertDescription>
                    </>
                  )}
                </Alert>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
