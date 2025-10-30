import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useCartStore } from '@/stores/cartStore';
import { createRoamOrder, createMockOrder, clearUserCart } from '@/lib/orderUtils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { Loader2, ShoppingBag, CheckCircle, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/Header';

export default function Checkout() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { items, clearCart } = useCartStore();
  const [isProcessing, setIsProcessing] = useState(false);
  const [orderComplete, setOrderComplete] = useState(false);
  const [orderId, setOrderId] = useState<string | null>(null);

  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);
  const totalPrice = items.reduce((sum, item) => sum + parseFloat(item.price.amount) * item.quantity, 0);
  const currency = items[0]?.price.currencyCode || 'USD';

  // Redirect if cart is empty
  if (items.length === 0 && !orderComplete) {
    navigate('/');
    return null;
  }

  const handleCompleteOrder = async () => {
    if (!user) {
      toast.error('Authentication required');
      navigate('/auth', { state: { from: { pathname: '/checkout' } } });
      return;
    }

    setIsProcessing(true);

    try {
      // Get user profile for full name
      const { data: profile } = await import('@/integrations/supabase/client').then(m => 
        m.supabase.from('profiles').select('full_name').eq('id', user.id).single()
      );

      // Create Roam order via API
      const newOrderId = await createRoamOrder(
        user.id,
        user.email || '',
        profile?.full_name || null,
        items
      );

      // Clear cart from database and local storage
      await clearUserCart(user.id);
      clearCart();

      // Show success
      setOrderId(newOrderId);
      setOrderComplete(true);

      toast.success('Order placed successfully!', {
        description: 'Your eSIM is being prepared. You\'ll be notified when ready.',
        icon: <CheckCircle className="h-5 w-5" />
      });
    } catch (error) {
      console.error('Order creation failed:', error);
      toast.error('Order failed', {
        description: 'Please try again or contact support',
        icon: <AlertCircle className="h-5 w-5" />
      });
    } finally {
      setIsProcessing(false);
    }
  };

  if (orderComplete && orderId) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <div className="bg-gradient-to-br from-background via-background to-secondary/20 py-12 px-4">
          <div className="max-w-2xl mx-auto">
          <Card className="border-2 border-primary/20">
            <CardHeader className="text-center space-y-4">
              <div className="mx-auto w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center">
                <CheckCircle className="w-10 h-10 text-primary" />
              </div>
              <div>
                <CardTitle className="text-3xl">Order Placed!</CardTitle>
                <CardDescription className="text-lg mt-2">
                  Your order is being processed
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="bg-muted/50 p-4 rounded-lg space-y-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Order ID</span>
                  <span className="font-mono text-sm">{orderId.slice(0, 8)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Items</span>
                  <span className="font-semibold">{totalItems}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Total</span>
                  <span className="font-bold text-primary">{currency} ${totalPrice.toFixed(2)}</span>
                </div>
              </div>

              <div className="bg-primary/5 border border-primary/20 p-4 rounded-lg">
                <p className="text-sm text-center">
                  <Badge variant="secondary" className="mb-2">PROCESSING</Badge>
                  <br />
                  Your eSIM is being prepared by our partner. Estimated fulfillment: ~5 minutes.
                  <br />
                  We'll update your order when it's ready.
                </p>
              </div>
            </CardContent>
            <CardFooter className="flex flex-col gap-2">
              <Button
                onClick={() => navigate(`/order/${orderId}`)}
                className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
                size="lg"
              >
                View Order Details
              </Button>
              <Button
                onClick={() => navigate('/')}
                variant="outline"
                className="w-full"
              >
                Continue Shopping
              </Button>
            </CardFooter>
          </Card>
        </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="bg-gradient-to-br from-background via-background to-secondary/20 py-12 px-4">
        <div className="max-w-4xl mx-auto">
        <div className="mb-6">
          <h1 className="text-3xl font-bold mb-2">Checkout</h1>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="bg-yellow-500/10 border-yellow-500/50 text-yellow-700 dark:text-yellow-400">
              TEST MODE
            </Badge>
            <p className="text-sm text-muted-foreground">
              This is a test checkout - no real payment will be processed
            </p>
          </div>
        </div>

        <div className="grid lg:grid-cols-3 gap-6">
          {/* Order Summary */}
          <div className="lg:col-span-2 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShoppingBag className="h-5 w-5" />
                  Order Summary
                </CardTitle>
                <CardDescription>{totalItems} item{totalItems !== 1 ? 's' : ''} in your order</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {items.map((item) => (
                  <div key={item.variantId} className="flex gap-4 p-3 bg-muted/30 rounded-lg">
                    <div className="w-20 h-20 bg-background rounded-md overflow-hidden flex-shrink-0">
                      {item.product.node.images?.edges?.[0]?.node && (
                        <img
                          src={item.product.node.images.edges[0].node.url}
                          alt={item.product.node.title}
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                    
                    <div className="flex-1">
                      <h4 className="font-semibold">{item.product.node.title}</h4>
                      <p className="text-sm text-muted-foreground">
                        {item.selectedOptions.map(option => option.value).join(' • ')}
                      </p>
                      <div className="flex items-center justify-between mt-2">
                        <span className="text-sm text-muted-foreground">Qty: {item.quantity}</span>
                        <span className="font-bold text-primary">
                          {item.price.currencyCode} ${parseFloat(item.price.amount).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Customer Info */}
            <Card>
              <CardHeader>
                <CardTitle>Customer Information</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Email</span>
                  <span className="font-medium">{user?.email}</span>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Payment Summary */}
          <div className="lg:col-span-1">
            <Card className="sticky top-6">
              <CardHeader>
                <CardTitle>Total</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span>${totalPrice.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Tax</span>
                    <span>$0.00</span>
                  </div>
                  <Separator />
                  <div className="flex justify-between">
                    <span className="font-semibold">Total</span>
                    <span className="text-2xl font-bold bg-gradient-primary bg-clip-text text-transparent">
                      ${totalPrice.toFixed(2)}
                    </span>
                  </div>
                </div>

                <div className="bg-primary/5 border border-primary/20 p-3 rounded-lg">
                  <p className="text-xs text-center text-muted-foreground">
                    By placing this test order, you'll receive mock eSIM activation codes and QR codes for testing purposes.
                  </p>
                </div>
              </CardContent>
              <CardFooter>
                <Button
                  onClick={handleCompleteOrder}
                  disabled={isProcessing}
                  className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
                  size="lg"
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Processing Order...
                    </>
                  ) : (
                    'Complete Test Order'
                  )}
                </Button>
              </CardFooter>
            </Card>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
