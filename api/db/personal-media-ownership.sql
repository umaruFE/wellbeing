CREATE TABLE IF NOT EXISTS audio_assets (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  audio_url text NOT NULL,
  duration text,
  tags text[],
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE ppt_images ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE videos ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE audio_assets ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS ppt_images_owner_created_idx ON ppt_images(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS videos_owner_created_idx ON videos(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audio_assets_owner_created_idx ON audio_assets(user_id, created_at DESC);
