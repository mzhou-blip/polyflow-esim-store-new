import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';

interface UseOrderPollingOptions {
  enabled: boolean;
  userId: string | undefined;
  onOrderFound?: (orderId: string) => void;
  maxAttempts?: number;
  intervalMs?: number;
}

interface PollingState {
  isPolling: boolean;
  attempts: number;
  timedOut: boolean;
  foundOrderId: string | null;
}

export const useOrderPolling = ({
  enabled,
  userId,
  onOrderFound,
  maxAttempts = 15, // 15 attempts * 2 seconds = 30 seconds
  intervalMs = 2000, // Poll every 2 seconds
}: UseOrderPollingOptions) => {
  const [state, setState] = useState<PollingState>({
    isPolling: false,
    attempts: 0,
    timedOut: false,
    foundOrderId: null,
  });

  const checkForNewOrder = useCallback(async () => {
    if (!userId) return null;

    // Get the most recent order (created in last 2 minutes)
    const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    
    const { data, error } = await supabase
      .from('orders')
      .select('id, created_at, shopify_order_number')
      .eq('user_id', userId)
      .gte('created_at', twoMinutesAgo)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (error) {
      console.log('No new orders yet:', error.message);
      return null;
    }

    return data;
  }, [userId]);

  useEffect(() => {
    if (!enabled || !userId) {
      return;
    }

    setState(prev => ({ ...prev, isPolling: true }));
    let intervalId: NodeJS.Timeout;
    let currentAttempt = 0;

    const poll = async () => {
      currentAttempt++;
      console.log(`🔍 Polling for order (attempt ${currentAttempt}/${maxAttempts})...`);
      
      setState(prev => ({ ...prev, attempts: currentAttempt }));

      const order = await checkForNewOrder();

      if (order) {
        console.log('✅ Order found:', order.shopify_order_number);
        setState({
          isPolling: false,
          attempts: currentAttempt,
          timedOut: false,
          foundOrderId: order.id,
        });
        onOrderFound?.(order.id);
        clearInterval(intervalId);
      } else if (currentAttempt >= maxAttempts) {
        console.log('⏱️ Polling timed out after', currentAttempt, 'attempts');
        setState({
          isPolling: false,
          attempts: currentAttempt,
          timedOut: true,
          foundOrderId: null,
        });
        clearInterval(intervalId);
      }
    };

    // Initial check immediately
    poll();

    // Then poll at intervals
    intervalId = setInterval(poll, intervalMs);

    return () => {
      clearInterval(intervalId);
    };
  }, [enabled, userId, checkForNewOrder, onOrderFound, maxAttempts, intervalMs]);

  return state;
};
