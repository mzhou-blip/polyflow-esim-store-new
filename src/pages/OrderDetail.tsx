import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import { Loader2, ArrowLeft, Copy, QrCode, Package, CheckCircle2, Clock, AlertCircle, RefreshCw } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { format } from 'date-fns';
import { ESimProfileCard } from '@/components/ESimProfileCard';
import { ESimProfileDialog } from '@/components/ESimProfileDialog';
import { ShareDialog } from '@/components/ShareDialog';
import { ParsedESimProfile, mapDatabaseToUI, groupESimsByProduct } from '@/lib/esimDataMapper';
import { useShopifyProduct } from '@/hooks/useShopifyProduct';
import { useShopifyProductBySearch } from '@/hooks/useShopifyProductBySearch';
import { getProductImage } from '@/lib/shopifyProductUtils';

interface OrderData {
  id: string;
  shopify_order_number: string;
  created_at: string;
  completed_at: string | null;
  total_amount: number;
  currency: string;
  status: string;
  items: any[];
  esim_activation_codes: any[];
  esim_qr_codes: any[];
  customer_name: string;
  customer_email: string;
  tracking_number: string | null;
  roam_order_id: string | null;
  roam_status: string | null;
  estimated_fulfillment_time: string | null;
  last_fulfillment_error: string | null;
  fulfillment_completed_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  refund_id: string | null;
  refunded_at: string | null;
}

const OrderDetail = () => {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [order, setOrder] = useState<OrderData | null>(null);
  const [esimProfiles, setEsimProfiles] = useState<ParsedESimProfile[]>([]);
  const [selectedEsim, setSelectedEsim] = useState<ParsedESimProfile | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [shareEsimId, setShareEsimId] = useState<string>("");
  const [shareProductTitle, setShareProductTitle] = useState<string>("");

  useEffect(() => {
    if (user && id) {
      loadOrder();
      loadEsimProfiles();
    }
  }, [id, user]);

  const loadOrder = async () => {
    if (!user || !id) return;

    setLoading(true);
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .eq('id', id)
      .eq('user_id', user.id)
      .single();

    setLoading(false);

    if (error) {
      console.error('Error loading order:', error);
      toast.error('Order not found');
      navigate('/orders');
      return;
    }

    setOrder(data as OrderData);
  };

  const loadEsimProfiles = async () => {
    if (!user || !id) return;

    try {
      const { data, error } = await supabase
        .from('esim_profiles')
        .select(`
          *,
          orders!inner(shopify_order_number, items)
        `)
        .eq('order_id', id)
        .eq('user_id', user.id);

      if (error) throw error;

      if (data && data.length > 0) {
        const mapped = data.map(record => mapDatabaseToUI(record));
        setEsimProfiles(mapped);
      }
    } catch (error) {
      console.error('Error loading eSIM profiles:', error);
    }
  };

  const handleRefreshEsim = async (esimId: string) => {
    try {
      const { data, error } = await supabase.functions.invoke('refresh-esim-status', {
        body: { esimProfileId: esimId }
      });

      if (error) throw error;

      if (data.success) {
        toast.success('eSIM status refreshed!');
        await loadEsimProfiles();
      } else {
        toast.error(data.error || 'Failed to refresh status');
      }
    } catch (error) {
      console.error('Error refreshing eSIM:', error);
      toast.error('Failed to refresh eSIM status');
    }
  };

  const handleViewDetails = (esim: ParsedESimProfile) => {
    setSelectedEsim(esim);
    setDialogOpen(true);
  };

  const handleShare = (esim: ParsedESimProfile) => {
    setShareEsimId(esim.id || '');
    setShareProductTitle(esim.productTitle);
    setShareDialogOpen(true);
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success('Copied to clipboard!');
  };

  const getErrorDetails = (order: OrderData) => {
    if (!order.last_fulfillment_error) return null;
    
    const error = order.last_fulfillment_error;
    
    // Check if error is about missing product mapping
    if (error.includes('not configured') || error.includes('not mapped')) {
      return {
        title: 'Product Not Configured',
        message: error,
        action: 'The product needs to be synced with Roam. Please contact support.',
        showRefresh: false
      };
    }
    
    // Check if error is about Roam API
    if (error.includes('Roam API') || error.includes('API error')) {
      return {
        title: 'Service Connection Error',
        message: error,
        action: 'There was an issue connecting to our service. Please try again later or contact support.',
        showRefresh: true
      };
    }
    
    // Generic error
    return {
      title: 'Order Processing Failed',
      message: error,
      action: 'Please contact support at support@esimquest.com for assistance.',
      showRefresh: false
    };
  };

  const checkOrderStatus = async () => {
    if (!user || !id) return;
    
    setRefreshing(true);
    
    try {
      const { data, error } = await supabase.functions.invoke('roam-manual-fulfillment', {
        body: { orderId: id }
      });
      
      if (error) {
        console.error('Error checking status:', error);
        if (error.message?.includes('wait') || error.message?.includes('seconds')) {
          toast.error(error.message);
        } else {
          toast.error('Failed to check status. Please try again.');
        }
        setRefreshing(false);
        return;
      }
      
      if (!data.success) {
        if (data.rateLimited) {
          toast.error(data.error);
        } else if (data.error?.includes('not ready') || data.error?.includes('processing')) {
          toast.info('Order is still being processed by Roam. Please check back in a few minutes.');
        } else {
          toast.error(data.error || 'Failed to check order status');
        }
        setRefreshing(false);
        return;
      }
      
      // Reload order from database to show updated data
      await loadOrder();
      setRefreshing(false);
      
      if (data.order?.status === 'completed') {
        toast.success('✅ eSIM codes retrieved! Your order is ready.');
      } else if (data.order?.status === 'processing') {
        toast.info('Order checked. Still being prepared by Roam.');
      } else {
        toast.success('Order status updated');
      }
    } catch (error) {
      console.error('Error checking order status:', error);
      toast.error('Failed to check order status');
      setRefreshing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-12 h-12 animate-spin text-primary" />
      </div>
    );
  }

  if (!order) {
    return null;
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed':
        return 'default';
      case 'processing':
        return 'secondary';
      case 'pending':
        return 'outline';
      case 'cancelled':
        return 'secondary';
      case 'failed':
      case 'refunded':
        return 'destructive';
      default:
        return 'outline';
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/5 via-background to-secondary/5 p-4">
      <div className="max-w-4xl mx-auto space-y-6 py-8">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate('/orders')}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex-1">
            <h1 className="text-3xl font-bold">Order #{order.shopify_order_number}</h1>
            <p className="text-muted-foreground">
              Placed on {format(new Date(order.created_at), 'PPP')}
            </p>
          </div>
          <Badge variant={getStatusColor(order.status)}>
            {order.status}
          </Badge>
        </div>

        {/* Pending Order Status */}
        {order.status === 'pending' && (
          <Card className="border-yellow-500/50 bg-yellow-500/5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-yellow-600" />
                Order Pending
              </CardTitle>
              <CardDescription>
                Your order is waiting to be processed
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Please wait while we process your order...
              </p>
            </CardContent>
          </Card>
        )}

        {/* Processing Order Status */}
        {order.status === 'processing' && (
          <Card className="border-primary/50 bg-primary/5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                eSIM Being Prepared
              </CardTitle>
              <CardDescription>
                Your eSIM order is being fulfilled by our partner
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {order.roam_order_id && (
                <div className="bg-muted/50 p-3 rounded-lg">
                  <p className="text-sm text-muted-foreground">Roam Order ID</p>
                  <p className="font-mono text-sm">{order.roam_order_id}</p>
                </div>
              )}
              {order.estimated_fulfillment_time && (
                <div className="bg-muted/50 p-3 rounded-lg">
                  <p className="text-sm text-muted-foreground">Estimated Fulfillment</p>
                  <p className="text-sm">{format(new Date(order.estimated_fulfillment_time), 'PPp')}</p>
                </div>
              )}
              <p className="text-sm text-muted-foreground">
                Your eSIM codes will appear here when ready. You can refresh this page to check the status.
              </p>
              <Button 
                onClick={checkOrderStatus} 
                disabled={refreshing}
                variant="outline"
                className="w-full"
              >
                {refreshing ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Checking with Roam...
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-4 h-4 mr-2" />
                    Check with Roam
                  </>
                )}
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Cancelled Order Status */}
        {order.status === 'cancelled' && (
          <Card className="border-orange-500/50 bg-orange-500/5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <AlertCircle className="h-5 w-5 text-orange-600" />
                Order Cancelled
              </CardTitle>
              <CardDescription>
                This order was cancelled
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Alert className="border-orange-500/50 bg-orange-500/5">
                <AlertCircle className="h-4 w-4 text-orange-600" />
                <AlertTitle>Product Unavailable</AlertTitle>
                <AlertDescription>
                  The product you ordered is temporarily out of stock. Your order has been cancelled and a full refund has been processed automatically.
                </AlertDescription>
              </Alert>
              
              {order.cancel_reason && (
                <div className="bg-muted/50 p-3 rounded-lg">
                  <p className="text-sm text-muted-foreground">Cancellation Reason</p>
                  <p className="text-sm font-medium">{order.cancel_reason}</p>
                </div>
              )}
              
              {order.cancelled_at && (
                <div className="bg-muted/50 p-3 rounded-lg">
                  <p className="text-sm text-muted-foreground">Cancelled On</p>
                  <p className="text-sm">{format(new Date(order.cancelled_at), 'PPp')}</p>
                </div>
              )}
              
              {order.refund_id && (
                <div className="bg-muted/50 p-3 rounded-lg">
                  <p className="text-sm text-muted-foreground">Refund Status</p>
                  <p className="text-sm font-medium text-green-600">✓ Refund Processed</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Your refund will appear in your account within 5-10 business days
                  </p>
                </div>
              )}

              <p className="text-sm text-muted-foreground">
                You have received an email confirmation about the cancellation and refund. If you have any questions, please contact support at support@esimquest.com.
              </p>
            </CardContent>
          </Card>
        )}

        {/* Failed Order Status */}
        {order.status === 'failed' && (
          <Card className="border-destructive/50 bg-destructive/5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <AlertCircle className="h-5 w-5 text-destructive" />
                {getErrorDetails(order)?.title || 'Order Failed'}
              </CardTitle>
              <CardDescription>
                There was an issue processing your order
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Error Details</AlertTitle>
                <AlertDescription>
                  {getErrorDetails(order)?.message || order.last_fulfillment_error || 'An unknown error occurred'}
                </AlertDescription>
              </Alert>
              
              <p className="text-sm text-muted-foreground">
                {getErrorDetails(order)?.action}
              </p>
              
              {getErrorDetails(order)?.showRefresh && (
                <Button 
                  onClick={checkOrderStatus} 
                  disabled={refreshing}
                  variant="outline"
                  className="w-full"
                >
                  {refreshing ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Checking with Roam...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-4 h-4 mr-2" />
                      Retry with Roam
                    </>
                  )}
                </Button>
              )}
            </CardContent>
          </Card>
        )}

        {/* Completed Order with eSIM Profiles */}
        {order.status === 'completed' && esimProfiles.length > 0 && (
          <Card className="border-primary">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <QrCode className="h-5 w-5" />
                Your eSIM Profiles
              </CardTitle>
              <CardDescription>
                Manage and activate your eSIM profiles
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {groupESimsByProduct(esimProfiles).map((group) => (
                <div key={group.productCode} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold">
                      {group.productTitle} ({group.totalCount} eSIM{group.totalCount > 1 ? 's' : ''})
                    </h3>
                    <div className="text-sm text-muted-foreground">
                      {group.dataDisplay} / {group.durationDisplay}
                    </div>
                  </div>
                  <div className="grid md:grid-cols-2 gap-3">
                    {group.esims.map((esim) => {
                      const ESimCardWithImage = () => {
                        const directProduct = useShopifyProduct(esim.orderItems?.product_id);
                        const skuSearchQuery = !directProduct?.data?.node && esim.orderItems?.variant_sku 
                          ? `sku:${esim.orderItems.variant_sku}` 
                          : null;
                        const skuProduct = useShopifyProductBySearch(skuSearchQuery);
                        
                        const product = directProduct?.data?.node ? directProduct.data : skuProduct?.data;
                        const productImage = getProductImage(product);

                        return (
                          <ESimProfileCard
                          key={esim.iccid}
                          esim={esim}
                          onViewDetails={() => handleViewDetails(esim)}
                          onShare={() => handleShare(esim)}
                            onRefresh={() => handleRefreshEsim(esim.id || '')}
                            productImage={productImage}
                          />
                        );
                      };

                      return <ESimCardWithImage key={esim.iccid} />;
                    })}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Fallback: Old JSONB eSIM display for backward compatibility */}
        {order.status === 'completed' && esimProfiles.length === 0 && order.esim_activation_codes && (
          <Card className="border-primary">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <QrCode className="h-5 w-5" />
                eSIM Activation Codes
              </CardTitle>
              <CardDescription>
                Use these codes to activate your eSIM on your device
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {order.esim_activation_codes.map((esim: any, idx: number) => (
                <div key={idx} className="border rounded-lg p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold">eSIM {idx + 1}</h4>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => copyToClipboard(esim.activation_code)}
                    >
                      <Copy className="h-4 w-4 mr-2" />
                      Copy Code
                    </Button>
                  </div>
                  <div className="bg-muted p-3 rounded text-center font-mono text-lg">
                    {esim.activation_code}
                  </div>
                  {esim.qr_code && (
                    <div className="flex justify-center p-4 bg-white rounded">
                      <img src={esim.qr_code} alt="QR Code" className="w-48 h-48" />
                    </div>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Package className="h-5 w-5" />
              Order Items
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {order.items?.map((item: any, idx: number) => (
              <div key={idx} className="flex justify-between items-start">
                <div>
                  <p className="font-medium">{item.product_title}</p>
                  {item.variant_title && (
                    <p className="text-xs text-muted-foreground">{item.variant_title}</p>
                  )}
                  <p className="text-sm text-muted-foreground">
                    Quantity: {item.quantity}
                  </p>
                </div>
                <p className="font-semibold">
                  {item.currency || order.currency} {(parseFloat(item.price || 0) * item.quantity).toFixed(2)}
                </p>
              </div>
            ))}
            <Separator />
            <div className="flex justify-between items-center text-lg font-bold">
              <span>Total</span>
              <span>{order.currency} {order.total_amount.toFixed(2)}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Order Timeline</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-primary mt-0.5" />
              <div>
                <p className="font-medium">Order Placed</p>
                <p className="text-sm text-muted-foreground">
                  {format(new Date(order.created_at), 'PPp')}
                </p>
              </div>
            </div>
            {order.status === 'processing' && (
              <div className="flex items-start gap-3">
                <Loader2 className="h-5 w-5 text-secondary mt-0.5 animate-spin" />
                <div>
                  <p className="font-medium">Processing</p>
                  <p className="text-sm text-muted-foreground">
                    Your order is being processed
                  </p>
                </div>
              </div>
            )}
            {order.status === 'completed' && order.completed_at && (
              <div className="flex items-start gap-3">
                <CheckCircle2 className="h-5 w-5 text-primary mt-0.5" />
                <div>
                  <p className="font-medium">Completed</p>
                  <p className="text-sm text-muted-foreground">
                    {format(new Date(order.completed_at), 'PPp')}
                  </p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Activation Instructions</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="list-decimal list-inside space-y-2 text-sm">
              <li>Open Settings on your device</li>
              <li>Go to Cellular/Mobile Data</li>
              <li>Tap "Add eSIM"</li>
              <li>Scan the QR code or enter the activation code manually</li>
              <li>Follow the on-screen instructions to complete setup</li>
            </ol>
            <p className="mt-4 text-sm text-muted-foreground">
              Need help? Contact us at support@esimquest.com
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Dialogs */}
      {selectedEsim && (() => {
        const ESimDialogWithImage = () => {
          const directProduct = useShopifyProduct(selectedEsim.orderItems?.product_id);
          const skuSearchQuery = !directProduct?.data?.node && selectedEsim.orderItems?.variant_sku 
            ? `sku:${selectedEsim.orderItems.variant_sku}` 
            : null;
          const skuProduct = useShopifyProductBySearch(skuSearchQuery);
          
          const product = directProduct?.data?.node ? directProduct.data : skuProduct?.data;
          const productImage = getProductImage(product);

          return (
            <ESimProfileDialog
              esim={selectedEsim}
              open={dialogOpen}
              onOpenChange={setDialogOpen}
              onShare={() => {
                if (selectedEsim) {
                  handleShare(selectedEsim);
                  setDialogOpen(false);
                }
              }}
              onRefresh={() => {
                if (selectedEsim) {
                  handleRefreshEsim(selectedEsim.id || '');
                }
              }}
              productImage={productImage}
            />
          );
        };
        return <ESimDialogWithImage />;
      })()}

      <ShareDialog
        esimProfileId={shareEsimId}
        productTitle={shareProductTitle}
        open={shareDialogOpen}
        onOpenChange={setShareDialogOpen}
      />
    </div>
  );
};

export default OrderDetail;
