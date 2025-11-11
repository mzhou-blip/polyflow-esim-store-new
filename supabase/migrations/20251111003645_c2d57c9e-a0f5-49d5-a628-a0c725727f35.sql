-- Add cancellation and refund tracking columns to orders table
ALTER TABLE public.orders
ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS cancel_reason TEXT,
ADD COLUMN IF NOT EXISTS refund_id TEXT,
ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMP WITH TIME ZONE;

-- Update order_status enum to include 'cancelled' status
ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'cancelled';

-- Add helpful comment
COMMENT ON COLUMN public.orders.cancelled_at IS 'Timestamp when the order was cancelled in Shopify';
COMMENT ON COLUMN public.orders.cancel_reason IS 'Human-readable reason for cancellation';
COMMENT ON COLUMN public.orders.refund_id IS 'Shopify refund ID from order cancellation';
COMMENT ON COLUMN public.orders.refunded_at IS 'Timestamp when refund was processed';