-- Apply after personal library writers use the authenticated owner and all legacy rows are assigned.
ALTER TABLE courses ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE ppt_images ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE videos ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE audio_assets ALTER COLUMN user_id SET NOT NULL;
