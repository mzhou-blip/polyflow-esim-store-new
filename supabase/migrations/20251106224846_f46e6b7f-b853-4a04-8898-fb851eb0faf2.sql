-- Add last_manual_check_at column for rate limiting
ALTER TABLE orders 
ADD COLUMN last_manual_check_at TIMESTAMP WITH TIME ZONE;