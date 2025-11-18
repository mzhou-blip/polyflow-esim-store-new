import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useCartStore } from '@/stores/cartStore';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Loader2, ArrowLeft, Package, Search, Calendar, CheckCircle2, Clock } from 'lucide-react';
import { format } from 'date-fns';
import { useOrderPolling } from '@/hooks/useOrderPolling';
import { toast } from 'sonner';
import { useShopifyProducts } from '@/hooks/useShopifyProducts';
import { matchOrderItemToProduct, getProductImage } from '@/lib/shopifyProductUtils';

interface Order {
  id: string;
  shopify_order_number: string;
  created_at: string;
  total_amount: number;
  currency: string;
  status: string;
  items: any[];
}

const Orders = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<Order[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const isReturningFromCheckout = searchParams.get('checkout') === 'success';
  const [pollingEnabled, setPollingEnabled] = useState(isReturningFromCheckout);

  // Fetch Shopify products for image matching
  const { data: productsData } = useShopifyProducts();

  // Poll for new orders when returning from checkout
  const pollingState = useOrderPolling({
    enabled: pollingEnabled,
    userId: user?.id,
    onOrderFound: (orderId) => {
      console.log('Order found:', orderId);
      toast.success('Order Confirmed!', {
        description: 'Your order has been successfully processed.',
        icon: <CheckCircle2 className="h-5 w-5" />,
      });
      // Reload orders to show the new one
      loadOrders();
      // Clear checkout param
      setSearchParams({});
    },
  });

  // Show timeout message
  useEffect(() => {
    if (pollingState.timedOut) {
      toast.info('Order Processing', {
        description: 'Your order is being processed. It may take a few minutes to appear.',
        icon: <Clock className="h-5 w-5" />,
        duration: 5000,
      });
      setPollingEnabled(false);
    }
  }, [pollingState.timedOut]);

  useEffect(() => {
    loadOrders();
    
    // Clear cart when user visits orders page
    // Check for pendingCheckout flag to clear cart after successful Shopify checkout
    const hasPendingCheckout = localStorage.getItem('pendingCheckout') === 'true';
    if (hasPendingCheckout) {
      const { clearCart } = useCartStore.getState();
      clearCart();
      localStorage.removeItem('pendingCheckout');
      console.log('✅ Cart cleared after checkout');
    }
  }, [user]);

  const loadOrders = async () => {
    if (!user) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    setLoading(false);

    if (error) {
      console.error('Error loading orders:', error);
      return;
    }

    setOrders((data || []) as Order[]);
  };

  const filteredOrders = orders.filter(order =>
    order.shopify_order_number?.toLowerCase().includes(searchTerm.toLowerCase())
  );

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

  // Show loading spinner during initial load OR when polling
  if (loading || pollingState.isPolling) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center space-y-4">
          <Loader2 className="w-12 h-12 animate-spin text-primary mx-auto" />
          {pollingState.isPolling && (
            <div className="space-y-2">
              <p className="text-lg font-semibold">Processing your order...</p>
              <p className="text-sm text-muted-foreground">
                Attempt {pollingState.attempts} of 15
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/5 via-background to-secondary/5 p-4">
      <div className="max-w-6xl mx-auto space-y-6 py-8">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex-1">
            <h1 className="text-3xl font-bold">My Orders</h1>
            <p className="text-muted-foreground">Track and manage your eSIM orders</p>
          </div>
          <Button variant="outline" onClick={() => navigate('/profile')}>
            Profile
          </Button>
        </div>

        {orders.length > 0 && (
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by order number..."
              className="pl-9"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        )}

        {filteredOrders.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12">
              <Package className="h-16 w-16 text-muted-foreground mb-4" />
              <h3 className="text-xl font-semibold mb-2">
                {orders.length === 0 ? 'No orders yet' : 'No matching orders'}
              </h3>
              <p className="text-muted-foreground text-center mb-6">
                {orders.length === 0 
                  ? 'Start shopping to see your orders here'
                  : 'Try a different search term'}
              </p>
              {orders.length === 0 && (
                <Button onClick={() => navigate('/')}>
                  Browse Products
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4">
            {filteredOrders.map((order) => (
              <Card 
                key={order.id} 
                className="cursor-pointer hover:shadow-md transition-shadow"
                onClick={() => navigate(`/order/${order.id}`)}
              >
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        Order #{order.shopify_order_number}
                        <Badge variant={getStatusColor(order.status)}>
                          {order.status}
                        </Badge>
                      </CardTitle>
                      <CardDescription className="flex items-center gap-2 mt-2">
                        <Calendar className="h-4 w-4" />
                        {format(new Date(order.created_at), 'PPP')}
                      </CardDescription>
                    </div>
                    <div className="text-right">
                      <p className="text-2xl font-bold">
                        {order.currency} {order.total_amount.toFixed(2)}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {order.items?.length || 0} item(s)
                      </p>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="flex gap-2 flex-wrap">
                    {order.items?.slice(0, 3).map((item: any, idx: number) => {
                      const products = productsData || [];
                      const matchedProduct = matchOrderItemToProduct(item, products);
                      const productImage = getProductImage(matchedProduct);
                      
                      return (
                        <div key={idx} className="flex items-center gap-2 text-sm bg-muted/50 px-3 py-2 rounded-md">
                          {productImage ? (
                            <img 
                              src={productImage}
                              alt={item.product_title}
                              className="w-6 h-4 rounded object-cover"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                            />
                          ) : (
                            <Package className="w-4 h-4 text-muted-foreground" />
                          )}
                          <span className="font-medium">{item.product_title}</span>
                          {item.variant_title && <span className="text-muted-foreground">- {item.variant_title}</span>}
                        </div>
                      );
                    })}
                    {order.items?.length > 3 && (
                      <div className="text-sm text-muted-foreground bg-muted/50 px-3 py-2 rounded-md">
                        +{order.items.length - 3} more
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default Orders;
