import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { storefrontApiRequest, type ShopifyProduct } from '@/lib/shopify';

export interface CartItem {
  product: ShopifyProduct;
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

// Extend CartItem for database storage
interface CartItemDB {
  id?: string;
  user_id: string;
  shopify_product_id: string;
  shopify_variant_id: string;
  product_title: string;
  variant_title: string | null;
  variant_sku: string | null;
  price_amount: number;
  price_currency: string;
  quantity: number;
  product_data: any;
}

interface CartStore {
  items: CartItem[];
  cartId: string | null;
  checkoutUrl: string | null;
  isLoading: boolean;
  userId: string | null;
  
  addItem: (item: CartItem) => void;
  updateQuantity: (variantId: string, quantity: number) => void;
  removeItem: (variantId: string) => void;
  clearCart: () => void;
  setCartId: (cartId: string) => void;
  setCheckoutUrl: (url: string) => void;
  setLoading: (loading: boolean) => void;
  setUserId: (userId: string | null) => void;
  syncCartToDatabase: (userId: string) => Promise<void>;
  loadCartFromDatabase: (userId: string) => Promise<void>;
  mergeAnonymousCart: (userId: string) => Promise<void>;
  createCheckout: () => Promise<void>;
}

const CART_CREATE_MUTATION = `
  mutation cartCreate($input: CartInput!) {
    cartCreate(input: $input) {
      cart {
        id
        checkoutUrl
        totalQuantity
        cost {
          totalAmount {
            amount
            currencyCode
          }
        }
      }
      userErrors {
        field
        message
      }
    }
  }
`;

export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => ({
      items: [],
      cartId: null,
      checkoutUrl: null,
      isLoading: false,
      userId: null,

      addItem: (item) => {
        const { items } = get();
        const existingItem = items.find(i => i.variantId === item.variantId);
        
        if (existingItem) {
          set({
            items: items.map(i =>
              i.variantId === item.variantId
                ? { ...i, quantity: i.quantity + item.quantity }
                : i
            )
          });
        } else {
          set({ items: [...items, item] });
        }
      },

      updateQuantity: (variantId, quantity) => {
        if (quantity <= 0) {
          get().removeItem(variantId);
          return;
        }
        
        set({
          items: get().items.map(item =>
            item.variantId === variantId ? { ...item, quantity } : item
          )
        });
      },

      removeItem: (variantId) => {
        set({
          items: get().items.filter(item => item.variantId !== variantId)
        });
      },

      clearCart: async () => {
        const { userId, items } = get();
        
        console.log('🗑️ Clearing cart...', { userId, itemCount: items.length });
        
        // Clear from state
        set({ items: [], cartId: null, checkoutUrl: null });
        
        // Clear from database if user is logged in
        if (userId) {
          try {
            const { supabase } = await import('@/integrations/supabase/client');
            const { error } = await supabase
              .from('cart_items')
              .delete()
              .eq('user_id', userId);
            
            if (error) {
              console.error('❌ Error clearing cart from database:', error);
            } else {
              console.log('✅ Cart cleared from database');
            }
          } catch (error) {
            console.error('❌ Error clearing cart from database:', error);
          }
        }
        
        console.log('✅ Cart cleared from localStorage');
      },

      setCartId: (cartId) => set({ cartId }),
      setCheckoutUrl: (checkoutUrl) => set({ checkoutUrl }),
      setLoading: (isLoading) => set({ isLoading }),
      setUserId: (userId) => set({ userId }),

      syncCartToDatabase: async (userId: string) => {
        if (!userId) return;
        const { items } = get();
        
        // Dynamically import supabase to avoid circular dependencies
        const { supabase } = await import('@/integrations/supabase/client');
        
        for (const item of items) {
          const cartItemData: any = {
            user_id: userId,
            shopify_product_id: item.product.node.id,
            shopify_variant_id: item.variantId,
            product_title: item.product.node.title,
            variant_title: item.variantTitle,
            variant_sku: item.variantSku,
            price_amount: parseFloat(item.price.amount),
            price_currency: item.price.currencyCode,
            quantity: item.quantity,
            product_data: item.product
          };
          
          await supabase.from('cart_items').upsert(cartItemData, {
            onConflict: 'user_id,shopify_variant_id'
          });
        }
      },

      loadCartFromDatabase: async (userId: string) => {
        if (!userId) return;
        
        const { supabase } = await import('@/integrations/supabase/client');
        
        const { data, error } = await supabase
          .from('cart_items')
          .select('*')
          .eq('user_id', userId);
        
        if (error) {
          console.error('Error loading cart:', error);
          return;
        }
        
        if (data && data.length > 0) {
          const dbItems: CartItem[] = data.map((item: any) => ({
            product: item.product_data,
            variantId: item.shopify_variant_id,
            variantTitle: item.variant_title || '',
            variantSku: item.variant_sku || '',
            price: {
              amount: item.price_amount.toString(),
              currencyCode: item.price_currency
            },
            quantity: item.quantity,
            selectedOptions: []
          }));
          
          set({ items: dbItems, userId });
        }
      },

      mergeAnonymousCart: async (userId: string) => {
        const { items } = get();
        if (items.length === 0) return;
        
        // Sync local cart to DB
        await get().syncCartToDatabase(userId);
        
        // Load merged cart from DB
        await get().loadCartFromDatabase(userId);
      },

      createCheckout: async () => {
        const { items, userId, setLoading, setCheckoutUrl } = get();
        if (items.length === 0) return;

        setLoading(true);
        try {
          const lines = items.map(item => ({
            quantity: item.quantity,
            merchandiseId: item.variantId,
          }));

          // Get user email for checkout
          const { supabase } = await import('@/integrations/supabase/client');
          const { data: profile } = await supabase
            .from('profiles')
            .select('email, full_name')
            .eq('id', userId)
            .single();

          const cartData = await storefrontApiRequest(CART_CREATE_MUTATION, {
            input: { 
              lines,
              buyerIdentity: {
                email: profile?.email || ''
              }
            },
          });

          if (cartData.data.cartCreate.userErrors.length > 0) {
            throw new Error(`Cart creation failed: ${cartData.data.cartCreate.userErrors.map((e: any) => e.message).join(', ')}`);
          }

          const cart = cartData.data.cartCreate.cart;
          
          if (!cart.checkoutUrl) {
            throw new Error('No checkout URL returned from Shopify');
          }

          const url = new URL(cart.checkoutUrl);
          url.searchParams.set('channel', 'online_store');
          const checkoutUrl = url.toString();
          setCheckoutUrl(checkoutUrl);
        } catch (error) {
          console.error('Error creating storefront checkout:', error);
          throw error;
        } finally {
          setLoading(false);
        }
      }
    }),
    {
      name: 'shopify-cart',
      storage: createJSONStorage(() => localStorage),
    }
  )
);
