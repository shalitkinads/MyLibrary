ALTER TABLE authors ADD COLUMN IF NOT EXISTS is_favorite boolean NOT NULL DEFAULT false;
ALTER TABLE authors ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE books ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE books ADD COLUMN IF NOT EXISTS trash_links jsonb NOT NULL DEFAULT '[]'::jsonb;
CREATE INDEX IF NOT EXISTS books_deleted_idx ON books(deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS authors_deleted_idx ON authors(deleted_at) WHERE deleted_at IS NOT NULL;
