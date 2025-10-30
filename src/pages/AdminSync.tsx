import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { syncProductMappings, type SyncResult } from '@/lib/productSync';
import { Loader2, CheckCircle, AlertCircle, Database } from 'lucide-react';
import { Header } from '@/components/Header';

export default function AdminSync() {
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<SyncResult | null>(null);
  
  const handleSync = async () => {
    setSyncing(true);
    setResult(null);
    
    try {
      const syncResult = await syncProductMappings();
      setResult(syncResult);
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
        <Card className="max-w-2xl mx-auto">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-5 w-5" />
              Product Sync
            </CardTitle>
            <CardDescription>
              Sync Roam products with Shopify store
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Alert>
              <AlertDescription>
                This will automatically create mappings between your Shopify products 
                and Roam product codes based on matching product names.
              </AlertDescription>
            </Alert>
            
            <Button 
              onClick={handleSync} 
              disabled={syncing}
              size="lg"
              className="w-full"
            >
              {syncing ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Syncing Products...
                </>
              ) : (
                'Start Product Sync'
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
                      <div><strong>Not Found in Shopify:</strong> {result.missing}</div>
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
  );
}
