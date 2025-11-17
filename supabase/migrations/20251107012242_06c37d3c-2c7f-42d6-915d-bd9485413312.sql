CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Create esim_profiles table to store individual eSIM profile data
CREATE TABLE public.esim_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  
  -- Product Information
  product_code TEXT NOT NULL,
  product_title TEXT NOT NULL,
  region TEXT NOT NULL,
  region_code TEXT,
  
  -- Package Details
  data_amount NUMERIC NOT NULL,
  data_unit TEXT NOT NULL,
  duration_amount INTEGER NOT NULL,
  duration_unit TEXT NOT NULL,
  price_amount NUMERIC,
  price_currency TEXT DEFAULT 'USD',
  
  -- eSIM Technical Data
  iccid TEXT NOT NULL UNIQUE,
  display_id TEXT,
  lpa_string TEXT NOT NULL,
  smdp_address TEXT,
  ios_activation_code TEXT,
  qr_code_url TEXT,
  
  -- Status & Usage
  status TEXT NOT NULL DEFAULT 'pending',
  roam_status TEXT,
  usage_data JSONB,
  data_remaining_bytes BIGINT,
  
  -- Timestamps
  purchased_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  activated_at TIMESTAMP WITH TIME ZONE,
  expires_at TIMESTAMP WITH TIME ZONE,
  last_synced_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  -- Status constraint
  CONSTRAINT esim_profiles_status_check CHECK (status IN ('pending', 'active', 'expired', 'cancelled'))
);

-- Create indexes for esim_profiles
CREATE INDEX idx_esim_profiles_user_id ON public.esim_profiles(user_id);
CREATE INDEX idx_esim_profiles_order_id ON public.esim_profiles(order_id);
CREATE INDEX idx_esim_profiles_status ON public.esim_profiles(status);
CREATE INDEX idx_esim_profiles_iccid ON public.esim_profiles(iccid);

-- Enable RLS on esim_profiles
ALTER TABLE public.esim_profiles ENABLE ROW LEVEL SECURITY;

-- RLS Policies for esim_profiles
CREATE POLICY "Users can view own eSIM profiles"
  ON public.esim_profiles
  FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own eSIM profiles"
  ON public.esim_profiles
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own eSIM profiles"
  ON public.esim_profiles
  FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Admins can view all eSIM profiles"
  ON public.esim_profiles
  FOR SELECT
  USING (public.has_role(auth.uid(), 'admin'));

-- Create trigger for updated_at on esim_profiles
CREATE TRIGGER update_esim_profiles_updated_at
  BEFORE UPDATE ON public.esim_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at();

-- Create esim_shares table for shareable eSIM profile links
CREATE TABLE public.esim_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  esim_profile_id UUID NOT NULL REFERENCES public.esim_profiles(id) ON DELETE CASCADE,
  share_token TEXT UNIQUE NOT NULL DEFAULT encode(extensions.gen_random_bytes(32), 'base64'),
  expires_at TIMESTAMP WITH TIME ZONE DEFAULT (NOW() + INTERVAL '90 days'),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  access_count INTEGER DEFAULT 0,
  last_accessed_at TIMESTAMP WITH TIME ZONE
);

-- Create indexes for esim_shares
CREATE INDEX idx_esim_shares_token ON public.esim_shares(share_token);
CREATE INDEX idx_esim_shares_profile ON public.esim_shares(esim_profile_id);

-- Enable RLS on esim_shares
ALTER TABLE public.esim_shares ENABLE ROW LEVEL SECURITY;

-- RLS Policies for esim_shares
CREATE POLICY "Anyone can view shares with valid token"
  ON public.esim_shares
  FOR SELECT
  USING (expires_at > NOW());

CREATE POLICY "Users can create shares for own eSIM profiles"
  ON public.esim_shares
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.esim_profiles
      WHERE esim_profiles.id = esim_shares.esim_profile_id
      AND esim_profiles.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can view own shares"
  ON public.esim_shares
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.esim_profiles
      WHERE esim_profiles.id = esim_shares.esim_profile_id
      AND esim_profiles.user_id = auth.uid()
    )
  );