-- Rename roam_status to status (direct Roam status usage)
-- This simplifies our data model by removing the internal status mapping layer

-- Step 1: Drop the old internal status column
ALTER TABLE esim_profiles DROP COLUMN IF EXISTS status;

-- Step 2: Rename roam_status to status
ALTER TABLE esim_profiles 
  RENAME COLUMN roam_status TO status;

-- Step 3: Set default to 'new' (Roam's initial status)
ALTER TABLE esim_profiles 
  ALTER COLUMN status SET DEFAULT 'new';

-- Step 4: Ensure status column is not null
ALTER TABLE esim_profiles 
  ALTER COLUMN status SET NOT NULL;