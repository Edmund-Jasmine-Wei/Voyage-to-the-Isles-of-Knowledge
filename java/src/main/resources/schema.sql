CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  cover INTEGER NOT NULL DEFAULT 3,
  exam TEXT NOT NULL DEFAULT '',
  goal INTEGER NOT NULL DEFAULT 80,
  minutes INTEGER NOT NULL DEFAULT 30,
  updated INTEGER NOT NULL DEFAULT 0,
  created_from_sample INTEGER,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sources (
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'notes',
  pages_json TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (course_id, id)
);
CREATE INDEX IF NOT EXISTS idx_sources_course ON sources(course_id);

CREATE TABLE IF NOT EXISTS points (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  section TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  explanation TEXT NOT NULL DEFAULT '',
  examples_json TEXT NOT NULL DEFAULT '[]',
  misconceptions_json TEXT NOT NULL DEFAULT '[]',
  importance INTEGER NOT NULL DEFAULT 3,
  priority INTEGER NOT NULL DEFAULT 2,
  reason TEXT NOT NULL DEFAULT '',
  origin TEXT NOT NULL DEFAULT 'local',
  source_id TEXT NOT NULL DEFAULT '',
  page INTEGER NOT NULL DEFAULT 0,
  quote TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_points_course ON points(course_id);

CREATE TABLE IF NOT EXISTS point_relations (
  point_id TEXT NOT NULL REFERENCES points(id) ON DELETE CASCADE,
  prerequisite_id TEXT NOT NULL REFERENCES points(id) ON DELETE CASCADE,
  PRIMARY KEY (point_id, prerequisite_id)
);
CREATE INDEX IF NOT EXISTS idx_relations_prerequisite ON point_relations(prerequisite_id);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  point_id TEXT NOT NULL REFERENCES points(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'fill',
  stem TEXT NOT NULL,
  options_json TEXT NOT NULL DEFAULT '[]',
  answer TEXT NOT NULL DEFAULT '',
  key_points_json TEXT NOT NULL DEFAULT '[]',
  explanation TEXT NOT NULL DEFAULT '',
  difficulty INTEGER NOT NULL DEFAULT 2,
  origin TEXT NOT NULL DEFAULT 'local',
  source_id TEXT NOT NULL DEFAULT '',
  page INTEGER NOT NULL DEFAULT 0,
  quote TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_questions_point ON questions(point_id);
CREATE INDEX IF NOT EXISTS idx_questions_course ON questions(course_id);

CREATE TABLE IF NOT EXISTS flashcards (
  id TEXT PRIMARY KEY,
  point_id TEXT NOT NULL REFERENCES points(id) ON DELETE CASCADE,
  front TEXT NOT NULL,
  back TEXT NOT NULL,
  origin TEXT NOT NULL DEFAULT 'local',
  source_id TEXT NOT NULL DEFAULT '',
  page INTEGER NOT NULL DEFAULT 0,
  quote TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_flashcards_point ON flashcards(point_id);

CREATE TABLE IF NOT EXISTS citations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  page INTEGER NOT NULL DEFAULT 0,
  quote TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_citations_entity ON citations(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS point_progress (
  point_id TEXT PRIMARY KEY REFERENCES points(id) ON DELETE CASCADE,
  tries INTEGER NOT NULL DEFAULT 0,
  correct INTEGER NOT NULL DEFAULT 0,
  miss INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  ok INTEGER,
  day TEXT NOT NULL DEFAULT '',
  next TEXT NOT NULL DEFAULT '',
  last TEXT,
  mode TEXT
);

CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  point_id TEXT NOT NULL REFERENCES points(id) ON DELETE CASCADE,
  question_id TEXT REFERENCES questions(id) ON DELETE SET NULL,
  ok INTEGER NOT NULL,
  answer TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL DEFAULT '',
  day TEXT NOT NULL,
  created INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_attempts_point ON attempts(point_id);

CREATE TABLE IF NOT EXISTS generation_jobs (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  mode TEXT NOT NULL DEFAULT 'ai',
  status TEXT NOT NULL DEFAULT 'pending',
  model TEXT NOT NULL DEFAULT '',
  error TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_course ON generation_jobs(course_id);

CREATE TABLE IF NOT EXISTS generation_steps (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES generation_jobs(id) ON DELETE CASCADE,
  step_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  error TEXT NOT NULL DEFAULT '',
  cache_key TEXT NOT NULL DEFAULT '',
  result_json TEXT NOT NULL DEFAULT '{}',
  position INTEGER NOT NULL DEFAULT 0,
  UNIQUE (job_id, step_key)
);
CREATE INDEX IF NOT EXISTS idx_steps_job ON generation_steps(job_id);

CREATE TABLE IF NOT EXISTS generation_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  model TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL,
  data_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_versions_course ON generation_versions(course_id);

CREATE TABLE IF NOT EXISTS cache_entries (
  cache_key TEXT PRIMARY KEY,
  model TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created INTEGER NOT NULL
);
