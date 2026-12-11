-- Keep the module registry compatible with installations that predate
-- the central-core migration and already track the actor as updated_by.
-- Safe to run whether the column already exists or not.

ALTER TABLE public.sports_tenant_modules
  ADD COLUMN IF NOT EXISTS updated_by uuid
  REFERENCES auth.users(id) ON DELETE SET NULL;
