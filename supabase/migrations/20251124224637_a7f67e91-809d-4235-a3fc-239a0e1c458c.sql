-- Table to store OTP verification codes
CREATE TABLE IF NOT EXISTS public.email_verification_otps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  otp_code text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes'),
  verified_at timestamptz,
  attempts int NOT NULL DEFAULT 0,
  max_attempts int NOT NULL DEFAULT 5
);

-- Index for faster lookups
CREATE INDEX idx_email_verification_otps_user_id ON public.email_verification_otps(user_id);
CREATE INDEX idx_email_verification_otps_expires_at ON public.email_verification_otps(expires_at);

-- Enable RLS
ALTER TABLE public.email_verification_otps ENABLE ROW LEVEL SECURITY;

-- Policy: Users can read their own OTP records (for checking attempts)
CREATE POLICY "Users can view own OTPs"
  ON public.email_verification_otps
  FOR SELECT
  USING (auth.uid() = user_id);

-- Cleanup function to delete expired OTPs
CREATE OR REPLACE FUNCTION public.cleanup_expired_otps()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  DELETE FROM public.email_verification_otps
  WHERE expires_at < now();
END;
$$;