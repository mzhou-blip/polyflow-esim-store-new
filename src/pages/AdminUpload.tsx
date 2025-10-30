import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { setAdminToken, batchUploadProducts, ProductUploadResult } from '@/lib/shopifyAdmin';
import { getProducts } from '@/lib/productDataUtils';
import { Upload, CheckCircle, XCircle, AlertCircle, ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';

export default function AdminUpload() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [adminToken, setAdminTokenValue] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<ProductUploadResult[]>([]);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  // Check admin role
  useState(() => {
    if (user) {
      supabase
        .rpc('has_role', { _user_id: user.id, _role: 'admin' })
        .then(({ data }) => setIsAdmin(data || false));
    }
  });

  if (isAdmin === false) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <div className="container mx-auto px-4 py-8">
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              Access denied. Admin privileges required.
            </AlertDescription>
          </Alert>
        </div>
      </div>
    );
  }

  const products = getProducts();
  const totalProducts = products.length;

  const handleUpload = async () => {
    if (!adminToken.trim()) {
      toast.error('Please enter your Shopify Admin Access Token');
      return;
    }

    setUploading(true);
    setResults([]);
    setProgress(0);

    try {
      setAdminToken(adminToken);
      
      const uploadResults = await batchUploadProducts((current, total) => {
        setProgress((current / total) * 100);
      });

      setResults(uploadResults);
      
      const successCount = uploadResults.filter(r => r.success).length;
      const failCount = uploadResults.filter(r => !r.success).length;

      if (failCount === 0) {
        toast.success(`Successfully uploaded all ${successCount} products!`);
      } else {
        toast.warning(`Uploaded ${successCount} products with ${failCount} failures`);
      }

    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const successCount = results.filter(r => r.success).length;
  const failCount = results.filter(r => !r.success).length;

  return (
    <div className="min-h-screen bg-background">
      <Header />
      
      <div className="container mx-auto px-4 py-8 max-w-4xl">
        <Button
          variant="ghost"
          className="mb-6"
          onClick={() => navigate('/')}
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Home
        </Button>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Upload className="w-6 h-6" />
              Shopify Product Upload
            </CardTitle>
            <CardDescription>
              Upload {totalProducts} products from products.json to Shopify with Roam metafields
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-6">
            <Alert>
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                This tool creates products in Shopify with custom metafields for Roam integration.
                Make sure you have a Shopify Admin Access Token with <code>write_products</code> permission.
              </AlertDescription>
            </Alert>

            <div className="space-y-2">
              <Label htmlFor="token">Shopify Admin Access Token</Label>
              <Input
                id="token"
                type="password"
                placeholder="shpat_..."
                value={adminToken}
                onChange={(e) => setAdminTokenValue(e.target.value)}
                disabled={uploading}
              />
              <p className="text-xs text-muted-foreground">
                Your token is only used locally and never stored
              </p>
            </div>

            <Button
              onClick={handleUpload}
              disabled={uploading || !adminToken.trim()}
              className="w-full"
              size="lg"
            >
              {uploading ? (
                <>Uploading... {Math.round(progress)}%</>
              ) : (
                <>
                  <Upload className="w-4 h-4 mr-2" />
                  Upload {totalProducts} Products to Shopify
                </>
              )}
            </Button>

            {uploading && (
              <div className="space-y-2">
                <Progress value={progress} />
                <p className="text-sm text-center text-muted-foreground">
                  Uploading products... Please wait
                </p>
              </div>
            )}

            {results.length > 0 && (
              <div className="space-y-4">
                <div className="flex gap-4 justify-center">
                  <div className="flex items-center gap-2">
                    <CheckCircle className="w-5 h-5 text-green-600" />
                    <span className="font-semibold">{successCount} Success</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <XCircle className="w-5 h-5 text-destructive" />
                    <span className="font-semibold">{failCount} Failed</span>
                  </div>
                </div>

                <div className="border rounded-lg max-h-96 overflow-y-auto">
                  {results.map((result, idx) => (
                    <div
                      key={idx}
                      className={`p-3 border-b last:border-b-0 flex items-start gap-3 ${
                        result.success ? 'bg-green-50/50' : 'bg-red-50/50'
                      }`}
                    >
                      {result.success ? (
                        <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-5 h-5 text-destructive flex-shrink-0 mt-0.5" />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="font-medium truncate">{result.title}</p>
                        {result.error && (
                          <p className="text-xs text-destructive mt-1">{result.error}</p>
                        )}
                        {result.productId && (
                          <p className="text-xs text-muted-foreground mt-1">ID: {result.productId}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
