import { useEffect } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "@/hooks/useAuth";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { useCartStore } from "@/stores/cartStore";
import Index from "./pages/Index";
import ProductDetail from "./pages/ProductDetail";
import RegionProducts from "./pages/RegionProducts";
import Auth from "./pages/Auth";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import Profile from "./pages/Profile";
import Orders from "./pages/Orders";
import OrderDetail from "./pages/OrderDetail";
import OrderLookup from "./pages/OrderLookup";
import MyESims from "./pages/MyESims";
import PublicESimProfile from "./pages/PublicESimProfile";
import VerifyEmail from "./pages/VerifyEmail";

import AdminMetafieldSetup from "./pages/AdminMetafieldSetup";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => {
  const loadCart = useCartStore(state => state.loadCart);

  // Load cart on app initialization
  useEffect(() => {
    console.log('🚀 App initialized, loading cart from Shopify...');
    loadCart();
  }, [loadCart]);

  // Clear cart after successful checkout - with multiple detection methods
  useEffect(() => {
    const checkPendingCheckout = () => {
      const hasPendingCheckout = localStorage.getItem('pendingCheckout') === 'true';
      if (hasPendingCheckout) {
        console.log('🛒 Detected return from Shopify checkout, clearing cart...');
        const { clearCart } = useCartStore.getState();
        clearCart();
        localStorage.removeItem('pendingCheckout');
        console.log('✅ Cart cleared after checkout');
      }
    };
    
    // Check on mount
    checkPendingCheckout();
    
    // Check when tab becomes visible (user returns from checkout in another tab)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkPendingCheckout();
        
        // Also verify cart is still valid
        const { cartId, userId } = useCartStore.getState();
        if (cartId && userId) {
          // Silently check if cart should still exist
          import('@/integrations/supabase/client').then(({ supabase }) => {
            supabase
              .from('shopify_carts')
              .select('shopify_cart_id')
              .eq('user_id', userId)
              .eq('shopify_cart_id', cartId)
              .maybeSingle()
              .then(({ data }) => {
                if (!data) {
                  console.log('🗑️ Cart no longer in DB - clearing on visibility change');
                  useCartStore.getState().clearCart();
                }
              });
          });
        }
      }
    };
    
    // Check when window gains focus
    const handleFocus = () => {
      checkPendingCheckout();
    };
    
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<Index />} />
              <Route path="/region/:regionKey" element={<RegionProducts />} />
              <Route path="/product/:handle" element={<ProductDetail />} />
              <Route path="/auth" element={<Auth />} />
              <Route path="/verify-email" element={<VerifyEmail />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
              <Route path="/orders" element={<ProtectedRoute><Orders /></ProtectedRoute>} />
              <Route path="/order/:id" element={<ProtectedRoute><OrderDetail /></ProtectedRoute>} />
              <Route path="/order-lookup/:shopifyOrderNumber" element={<OrderLookup />} />
              <Route path="/my-esims" element={<ProtectedRoute><MyESims /></ProtectedRoute>} />
              <Route path="/esim-profile/:token" element={<PublicESimProfile />} />
              
              <Route path="/admin/metafield-setup" element={<AdminMetafieldSetup />} />
              {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </BrowserRouter>
        </TooltipProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
};

export default App;
