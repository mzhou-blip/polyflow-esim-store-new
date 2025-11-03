import { supabase } from '@/integrations/supabase/client';

/**
 * Clears the user's cart from the database
 */
export async function clearUserCart(userId: string): Promise<void> {
  if (!userId) return;

  const { error } = await supabase
    .from('cart_items')
    .delete()
    .eq('user_id', userId);

  if (error) {
    console.error('Error clearing cart:', error);
  }
}
