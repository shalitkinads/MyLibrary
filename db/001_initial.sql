CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY, value text NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token_hash text PRIMARY KEY, expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS authors (
 id uuid PRIMARY KEY, name text NOT NULL, name_key text NOT NULL UNIQUE,
 bio text NOT NULL DEFAULT '', photo text NOT NULL DEFAULT '', external_key text NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS books (
 id uuid PRIMARY KEY, title text NOT NULL, synopsis text NOT NULL DEFAULT '',
 original_year text NOT NULL DEFAULT '', country text NOT NULL DEFAULT '',
 genres text[] NOT NULL DEFAULT '{}', themes text[] NOT NULL DEFAULT '{}',
 reading text NOT NULL DEFAULT 'unknown' CHECK (reading IN ('unknown','unread','reading','read')),
 series text NOT NULL DEFAULT '', series_number text NOT NULL DEFAULT '',
 notes text NOT NULL DEFAULT '', cover text NOT NULL DEFAULT '',
 is_collection boolean NOT NULL DEFAULT false, source_refs jsonb NOT NULL DEFAULT '[]',
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS book_authors (
 book_id uuid NOT NULL REFERENCES books(id) ON DELETE CASCADE,
 author_id uuid NOT NULL REFERENCES authors(id), PRIMARY KEY(book_id,author_id)
);
CREATE TABLE IF NOT EXISTS editions (
 id uuid PRIMARY KEY, book_id uuid NOT NULL REFERENCES books(id) ON DELETE CASCADE,
 publisher text NOT NULL DEFAULT '', year text NOT NULL DEFAULT '', translator text NOT NULL DEFAULT '',
 isbn text NOT NULL DEFAULT '', cover text NOT NULL DEFAULT '', link text NOT NULL DEFAULT '',
 status text NOT NULL CHECK (status IN ('owned','wanted','reference')),
 external_key text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS edition_book_idx ON editions(book_id);
CREATE INDEX IF NOT EXISTS author_book_idx ON book_authors(author_id);
CREATE TABLE IF NOT EXISTS bibliography (
 id uuid PRIMARY KEY, author_id uuid NOT NULL REFERENCES authors(id), title text NOT NULL,
 year text NOT NULL DEFAULT '', external_key text NOT NULL DEFAULT '', cover text NOT NULL DEFAULT '',
 book_id uuid REFERENCES books(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS import_batches (
 id uuid PRIMARY KEY, filename text NOT NULL, rows jsonb NOT NULL,
 committed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
