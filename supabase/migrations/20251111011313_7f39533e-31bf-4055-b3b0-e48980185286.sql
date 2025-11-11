
-- Enable required extensions for scheduling
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- Grant execute permission to postgres role
GRANT USAGE ON SCHEMA cron TO postgres;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA cron TO postgres;

-- Schedule cart cleanup to run daily at 3 AM
SELECT cron.schedule(
  'cleanup-old-carts-daily',
  '0 3 * * *', -- Every day at 3 AM
  $$
  SELECT
    net.http_post(
        url:='https://ddspimcttvpgelogsvxp.supabase.co/functions/v1/cleanup-old-carts',
        headers:='{"Content-Type": "application/json", "Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRkc3BpbWN0dHZwZ2Vsb2dzdnhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjE2ODQwODIsImV4cCI6MjA3NzI2MDA4Mn0.NSVHe03_ykNQmzTDfNqTfKv8Rf8sfDju1BSmYW9cUY4"}'::jsonb,
        body:='{}'::jsonb
    ) as request_id;
  $$
);
