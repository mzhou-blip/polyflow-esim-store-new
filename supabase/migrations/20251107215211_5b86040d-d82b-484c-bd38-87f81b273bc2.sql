-- Add migration tracking column
ALTER TABLE orders 
ADD COLUMN IF NOT EXISTS migrated_to_profiles BOOLEAN DEFAULT FALSE;

-- Add indexes for performance
CREATE INDEX IF NOT EXISTS idx_orders_user_status_roam 
ON orders(user_id, status, roam_order_id) 
WHERE status = 'completed' AND roam_order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_esim_profiles_user_synced 
ON esim_profiles(user_id, last_synced_at);

CREATE INDEX IF NOT EXISTS idx_esim_profiles_order 
ON esim_profiles(order_id);