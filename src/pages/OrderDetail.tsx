import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import { Loader2, ArrowLeft, Copy, Download, QrCode, Package, CheckCircle2 } from 'lucide-react';
import { format } from 'date-fns';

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
}

const OrderDetail = () => {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState<OrderData | null>(null);

  useEffect(() => {
    loadOrder();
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

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success('Copied to clipboard!');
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

        {order.status === 'completed' && order.esim_activation_codes && (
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
                  <p className="font-medium">{item.title || item.name}</p>
                  <p className="text-sm text-muted-foreground">
                    Quantity: {item.quantity}
                  </p>
                </div>
                <p className="font-semibold">
                  {order.currency} {((item.price || 0) * item.quantity).toFixed(2)}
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
    </div>
  );
};

export default OrderDetail;
