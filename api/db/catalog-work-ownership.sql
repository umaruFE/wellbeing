ALTER TABLE ip_characters ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE ip_characters ADD COLUMN IF NOT EXISTS is_platform boolean NOT NULL DEFAULT false;
ALTER TABLE song_library ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE song_library ADD COLUMN IF NOT EXISTS is_platform boolean NOT NULL DEFAULT false;

-- Original built-in characters and melody tracks used by the activity editors.
UPDATE ip_characters SET is_platform = true WHERE user_id IS NULL AND NOT is_platform
  AND name IN ('小英老师', 'Tommy猫', 'Lily老师', 'Sam同学', 'Kitty兔');
UPDATE song_library SET is_platform = true WHERE user_id IS NULL AND NOT is_platform
  AND (name, melody_type) IN (('Edelweiss','Edelweiss'),('You Are My Sunshine','You Are My Sunshine'),
    ('Twinkle, Twinkle Little Star','Twinkle, Twinkle, Little Star'),
    ('If You''re Happy and You Know It','If You''re Happy and You Know It'));
