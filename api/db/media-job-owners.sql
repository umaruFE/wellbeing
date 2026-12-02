CREATE TABLE IF NOT EXISTS media_job_owners (
  kind text NOT NULL,
  external_id text NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_url text,
  PRIMARY KEY (kind, external_id)
);
