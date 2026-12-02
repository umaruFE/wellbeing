CREATE TABLE IF NOT EXISTS yoga_course_generation (
  work_id bigint PRIMARY KEY REFERENCES creative_works(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  input_hash text NOT NULL,
  attempt uuid NOT NULL,
  phase text NOT NULL CHECK (phase IN ('planning','designing','complete','failed')),
  plan jsonb,
  design jsonb,
  error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
