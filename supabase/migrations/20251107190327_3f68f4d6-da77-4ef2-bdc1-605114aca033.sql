-- Fix status constraint to include all possible statuses
ALTER TABLE public.esim_profiles DROP CONSTRAINT IF EXISTS esim_profiles_status_check;
ALTER TABLE public.esim_profiles ADD CONSTRAINT esim_profiles_status_check 
  CHECK (status IN ('pending', 'active', 'expired', 'depleted', 'failed'));

-- Enable realtime for esim_profiles table
ALTER PUBLICATION supabase_realtime ADD TABLE public.esim_profiles;