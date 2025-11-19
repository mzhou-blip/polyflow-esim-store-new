import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/Header';

const OrderLookup = () => {
  const { shopifyOrderNumber } = useParams();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const lookupOrder = async () => {
      if (!shopifyOrderNumber) {
        setError('No order number provided');
        return;
      }

      try {
        console.log('🔍 Looking up order:', shopifyOrderNumber);
        
        // Query for the order using shopify_order_number
        // Remove any # prefix if present
        const cleanOrderNumber = shopifyOrderNumber.replace(/^#/, '');
        
        const { data, error } = await supabase
          .from('orders')
          .select('id, user_id')
          .eq('shopify_order_number', cleanOrderNumber)
          .maybeSingle();

        if (error) {
          console.error('Error looking up order:', error);
          throw error;
        }

        if (!data) {
          console.log('❌ Order not found');
          setError('Order not found. It may still be processing.');
          toast.error('Order not found', {
            description: 'Your order may still be processing. Please check back in a few moments.'
          });
          
          // Redirect to orders page after 3 seconds
          setTimeout(() => {
            navigate('/orders');
          }, 3000);
          return;
        }

        console.log('✅ Order found, redirecting to:', data.id);
        
        // Redirect to the order detail page
        navigate(`/order/${data.id}`, { replace: true });
        
      } catch (err) {
        console.error('Lookup error:', err);
        setError('Unable to find order');
        toast.error('Unable to find order');
        
        // Redirect to orders page after 3 seconds
        setTimeout(() => {
          navigate('/orders');
        }, 3000);
      }
    };

    lookupOrder();
  }, [shopifyOrderNumber, navigate]);

  return (
    <>
      <Header />
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-purple-50 to-pink-50">
        <div className="text-center">
        {!error ? (
          <>
            <Loader2 className="h-12 w-12 animate-spin text-purple-600 mx-auto mb-4" />
            <h2 className="text-xl font-semibold text-gray-900 mb-2">
              Loading your order...
            </h2>
            <p className="text-gray-600">
              Order #{shopifyOrderNumber}
            </p>
          </>
        ) : (
          <>
            <div className="text-red-600 mb-4">
              <svg className="h-12 w-12 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-gray-900 mb-2">
              {error}
            </h2>
            <p className="text-gray-600">
              Redirecting to orders page...
            </p>
          </>
        )}
      </div>
    </div>
    </>
  );
};

export default OrderLookup;
