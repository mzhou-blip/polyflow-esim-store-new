import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { 
  storefrontApiRequest,
  type ShopifyProduct,
  CART_QUERY,
  CART_CREATE_MUTATION,
  CART_LINES_ADD_MUTATION,
  CART_LINES_UPDATE_MUTATION,
  CART_LINES_REMOVE_MUTATION,
  CART_BUYER_IDENTITY_UPDATE_MUTATION
} from '@/lib/shopify';

// Simplified cart item - loaded from Shopify
export interface CartItem {
  lineId: string; // Shopify cart line ID (needed for updates/removes)
  product: {
    id: string;
    title: string;
    handle: string;
    description: string;
    image?: {
      url: string;
      altText: string | null;
    };
  };
  variantId: string;
  variantTitle: string;
  variantSku: string;
  price: {
    amount: string;
    currencyCode: string;
  };
  quantity: number;
  selectedOptions: Array<{
    name: string;
    value: string;
  }>;
}

interface CartStore {
  // State
  items: CartItem[];
  cartId: string | null;
  checkoutUrl: string | null;
  isLoading: boolean;
  userId: string | null;
  
  // Actions
  loadCart: () => Promise<void>;
  addItem: (product: ShopifyProduct, variantId: string, quantity: number) => Promise<void>;
  updateQuantity: (lineId: string, quantity: number) => Promise<void>;
  removeItem: (lineId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  setUserId: (userId: string | null) => Promise<void>;
  syncCartWithUser: (userId: string, email: string) => Promise<void>;
  createCheckout: () => Promise<string>;
}

export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => ({
      items: [],
      cartId: null,
      checkoutUrl: null,
      isLoading: false,
      userId: null,

      // Load cart from Shopify with validation
      loadCart: async () => {
        const { cartId, userId } = get();
        if (!cartId) {
          set({ items: [] });
          return;
        }

        console.log('📦 Loading cart from Shopify...', { cartId, userId });
        set({ isLoading: true });

        try {
          // Step 1: Check if this cart was used in a recent order (last 24 hours)
          if (userId) {
            const { supabase } = await import('@/integrations/supabase/client');
            const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
            
            const { data: recentOrders } = await supabase
              .from('orders')
              .select('id')
              .eq('user_id', userId)
              .gte('created_at', oneDayAgo)
              .limit(1);
            
            if (recentOrders && recentOrders.length > 0) {
              // User has a recent order - this cart might be stale
              console.log('⚠️ Recent order detected - checking if cart is stale');
              
              // Verify cart still exists in DB
              const { data: dbCart } = await supabase
                .from('shopify_carts')
                .select('shopify_cart_id')
                .eq('user_id', userId)
                .eq('shopify_cart_id', cartId)
                .maybeSingle();
              
              if (!dbCart) {
                console.log('🗑️ Cart not in DB after recent order - clearing stale cart');
                await get().clearCart();
                return;
              }
            }
          }

          // Step 2: Load from Shopify
          const data = await storefrontApiRequest(CART_QUERY, { cartId });
          
          if (!data?.data?.cart) {
            // Cart expired or doesn't exist - clean up
            console.log('⚠️ Cart not found or expired, clearing local state');
            await get().clearCart();
            return;
          }

          const cart = data.data.cart;
          
          // Validate cart has checkout URL (not completed)
          if (!cart.checkoutUrl) {
            console.log('⚠️ Cart has no checkout URL (might be completed), clearing');
            await get().clearCart();
            return;
          }
          
          // Transform Shopify cart lines to our CartItem format
          const items: CartItem[] = cart.lines.edges.map((edge: any) => ({
            lineId: edge.node.id,
            product: {
              id: edge.node.merchandise.product.id,
              title: edge.node.merchandise.product.title,
              handle: edge.node.merchandise.product.handle,
              description: edge.node.merchandise.product.description,
              image: edge.node.merchandise.product.images.edges[0]?.node
            },
            variantId: edge.node.merchandise.id,
            variantTitle: edge.node.merchandise.title,
            variantSku: edge.node.merchandise.sku || '',
            price: edge.node.merchandise.price,
            quantity: edge.node.quantity,
            selectedOptions: edge.node.merchandise.selectedOptions
          }));

          // Add channel parameter to checkout URL
          let checkoutUrl = cart.checkoutUrl;
          if (checkoutUrl) {
            const url = new URL(checkoutUrl);
            url.searchParams.set('channel', 'online_store');
            checkoutUrl = url.toString();
          }

          set({ 
            items, 
            checkoutUrl 
          });

          console.log('✅ Cart loaded from Shopify', { itemCount: items.length });
        } catch (error) {
          console.error('❌ Error loading cart:', error);
          // On error, clear cart to prevent stuck state
          await get().clearCart();
        } finally {
          set({ isLoading: false });
        }
      },

      // Add item to cart (create cart if doesn't exist)
      addItem: async (product: ShopifyProduct, variantId: string, quantity: number) => {
        const { cartId, userId } = get();
        set({ isLoading: true });

        console.log('🛒 Adding item to cart...', { variantId, quantity, hasCartId: !!cartId });

        try {
          const lines = [{ merchandiseId: variantId, quantity }];

          if (!cartId) {
            // Create new cart
            console.log('📦 Creating new Shopify cart...');
            
            // Get user email if logged in
            let buyerIdentity = {};
            if (userId) {
              const { supabase } = await import('@/integrations/supabase/client');
              const { data: profile } = await supabase
                .from('profiles')
                .select('email')
                .eq('id', userId)
                .single();
              
              if (profile?.email) {
                buyerIdentity = { email: profile.email };
              }
            }

            const cartData = await storefrontApiRequest(CART_CREATE_MUTATION, {
              input: { 
                lines,
                buyerIdentity: Object.keys(buyerIdentity).length > 0 ? buyerIdentity : undefined
              }
            });

            if (cartData.data.cartCreate.userErrors.length > 0) {
              throw new Error(cartData.data.cartCreate.userErrors.map((e: any) => e.message).join(', '));
            }

            const newCartId = cartData.data.cartCreate.cart.id;
            const checkoutUrl = cartData.data.cartCreate.cart.checkoutUrl;
            
            // Add channel parameter
            const url = new URL(checkoutUrl);
            url.searchParams.set('channel', 'online_store');
            
            set({ cartId: newCartId, checkoutUrl: url.toString() });

            // Save to database if user is logged in
            if (userId) {
              const { supabase } = await import('@/integrations/supabase/client');
              await supabase
                .from('shopify_carts')
                .upsert({ 
                  user_id: userId, 
                  shopify_cart_id: newCartId 
                });
            }

            console.log('✅ New cart created', newCartId);
          } else {
            // Add to existing cart
            console.log('➕ Adding to existing cart...');
            
            const cartData = await storefrontApiRequest(CART_LINES_ADD_MUTATION, {
              cartId,
              lines
            });

            if (cartData.data.cartLinesAdd.userErrors.length > 0) {
              throw new Error(cartData.data.cartLinesAdd.userErrors.map((e: any) => e.message).join(', '));
            }

            console.log('✅ Item added to cart');
          }

          // Reload cart to get updated state
          await get().loadCart();
        } catch (error) {
          console.error('❌ Error adding item to cart:', error);
          throw error;
        } finally {
          set({ isLoading: false });
        }
      },

      // Update line quantity
      updateQuantity: async (lineId: string, quantity: number) => {
        const { cartId } = get();
        if (!cartId) return;

        if (quantity <= 0) {
          await get().removeItem(lineId);
          return;
        }

        console.log('🔄 Updating quantity...', { lineId, quantity });
        set({ isLoading: true });

        try {
          const cartData = await storefrontApiRequest(CART_LINES_UPDATE_MUTATION, {
            cartId,
            lines: [{ id: lineId, quantity }]
          });

          if (cartData.data.cartLinesUpdate.userErrors.length > 0) {
            throw new Error(cartData.data.cartLinesUpdate.userErrors.map((e: any) => e.message).join(', '));
          }

          // Reload cart
          await get().loadCart();
          console.log('✅ Quantity updated');
        } catch (error) {
          console.error('❌ Error updating quantity:', error);
          throw error;
        } finally {
          set({ isLoading: false });
        }
      },

      // Remove line from cart
      removeItem: async (lineId: string) => {
        const { cartId } = get();
        if (!cartId) return;

        console.log('🗑️ Removing item...', { lineId });
        set({ isLoading: true });

        try {
          const cartData = await storefrontApiRequest(CART_LINES_REMOVE_MUTATION, {
            cartId,
            lineIds: [lineId]
          });

          if (cartData.data.cartLinesRemove.userErrors.length > 0) {
            throw new Error(cartData.data.cartLinesRemove.userErrors.map((e: any) => e.message).join(', '));
          }

          // Reload cart
          await get().loadCart();
          console.log('✅ Item removed');
        } catch (error) {
          console.error('❌ Error removing item:', error);
          throw error;
        } finally {
          set({ isLoading: false });
        }
      },

      // Clear cart (after checkout or manually)
      clearCart: async () => {
        const { userId } = get();
        
        console.log('🗑️ Clearing cart...', { userId });
        
        // Clear from state and localStorage
        set({ items: [], cartId: null, checkoutUrl: null });
        
        // Clear from database if user is logged in
        if (userId) {
          try {
            const { supabase } = await import('@/integrations/supabase/client');
            await supabase
              .from('shopify_carts')
              .delete()
              .eq('user_id', userId);
            
            console.log('✅ Cart cleared from database');
          } catch (error) {
            console.error('❌ Error clearing cart from database:', error);
          }
        }
        
        console.log('✅ Cart cleared');
      },

      // Set user ID and load their cart
      setUserId: async (userId: string | null) => {
        const previousCartId = get().cartId;
        console.log('👤 setUserId called', { userId, previousCartId });
        set({ userId });

        if (!userId) {
          // User signed out - keep anonymous cart
          return;
        }

        // User signed in - check DB for their cart
        try {
          const { supabase } = await import('@/integrations/supabase/client');
          const { data, error } = await supabase
            .from('shopify_carts')
            .select('shopify_cart_id')
            .eq('user_id', userId)
            .maybeSingle(); // Use maybeSingle to distinguish "no row" from "error"

          if (error) {
            console.error('❌ Error loading user cart:', error);
            // On DB error, keep local cart as fallback
            return;
          }

          if (data?.shopify_cart_id) {
            // Case 1: User has a cart in DB
            console.log('✅ Found user cart in DB:', data.shopify_cart_id);
            set({ cartId: data.shopify_cart_id });
            await get().loadCart();
          } else {
            // Case 2: User has NO cart in DB (e.g., after order webhook cleared it)
            // This means any local cartId is STALE and must be cleared
            console.log('ℹ️ No cart in DB for user - clearing stale local cart');
            set({ items: [], cartId: null, checkoutUrl: null });
          }
        } catch (error) {
          console.error('❌ Unexpected error in setUserId:', error);
        }
      },

      // Sync anonymous cart with logged-in user
      syncCartWithUser: async (userId: string, email: string) => {
        const { cartId, items } = get();
        
        console.log('🔄 Syncing cart with user...', { userId, cartId, itemCount: items.length });

        if (cartId) {
          try {
            // Update buyer identity on Shopify cart
            const cartData = await storefrontApiRequest(CART_BUYER_IDENTITY_UPDATE_MUTATION, {
              cartId,
              buyerIdentity: { email }
            });

            if (cartData.data.cartBuyerIdentityUpdate.userErrors.length > 0) {
              console.error('⚠️ Error updating buyer identity:', cartData.data.cartBuyerIdentityUpdate.userErrors);
            }

            // Save cartId to database with better error handling
            const { supabase } = await import('@/integrations/supabase/client');
            const { error } = await supabase
              .from('shopify_carts')
              .upsert({ 
                user_id: userId, 
                shopify_cart_id: cartId 
              }, {
                onConflict: 'user_id'
              });

            if (error) {
              console.error('⚠️ Error saving cart to database:', error);
              // Don't throw - cart still works from localStorage
            } else {
              console.log('✅ Cart synced with user');
            }
          } catch (error) {
            console.error('❌ Error syncing cart:', error);
            // Don't throw - cart still works from localStorage
          }
        }

        set({ userId });
      },

      // Create checkout (now much simpler - just return the checkoutUrl)
      createCheckout: async () => {
        const { checkoutUrl, cartId } = get();
        
        if (!cartId) {
          throw new Error('No cart to checkout');
        }

        let url = checkoutUrl;

        // If no URL, reload cart to get it
        if (!url) {
          await get().loadCart();
          url = get().checkoutUrl;
        }
        
        if (!url) {
          throw new Error('No checkout URL available');
        }

        // Ensure channel parameter and return URL are set
        const checkoutUrlObj = new URL(url);
        
        // Set channel for online store access
        if (!checkoutUrlObj.searchParams.has('channel')) {
          checkoutUrlObj.searchParams.set('channel', 'online_store');
        }
        
        // Set return URL after checkout completion
        checkoutUrlObj.searchParams.set('return_to', `${window.location.origin}/orders`);
        
        url = checkoutUrlObj.toString();
        
        // Update state with corrected URL
        set({ checkoutUrl: url });

        return url;
      }
    }),
    {
      name: 'shopify-cart',
      storage: createJSONStorage(() => localStorage),
      // Only persist cartId, not items (they'll be loaded from Shopify)
      partialize: (state) => ({ 
        cartId: state.cartId,
        userId: state.userId
      })
    }
  )
);
