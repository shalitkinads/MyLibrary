ALTER TABLE authors ADD COLUMN IF NOT EXISTS profile_sources jsonb NOT NULL DEFAULT '{}'::jsonb;
