-- Create new table for storing Shopify cart IDs
CREATE TABLE IF NOT EXISTS public.shopify_carts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  shopify_cart_id text NOT NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE(user_id)
);

-- Enable RLS
ALTER TABLE public.shopify_carts ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Users can view own cart"
  ON public.shopify_carts
  FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own cart"
  ON public.shopify_carts
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own cart"
  ON public.shopify_carts
  FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own cart"
  ON public.shopify_carts
  FOR DELETE
  USING (auth.uid() = user_id);

-- Add updated_at trigger
CREATE TRIGGER update_shopify_carts_updated_at
  BEFORE UPDATE ON public.shopify_carts
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at();