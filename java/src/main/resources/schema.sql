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

CREATE TABLE IF NOT EXISTS fragments (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL,
  page INTEGER NOT NULL DEFAULT 0,
  quote TEXT NOT NULL,
  start_offset INTEGER NOT NULL DEFAULT 0,
  end_offset INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  self_ok INTEGER NOT NULL DEFAULT 0,
  self_next INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (course_id, source_id) REFERENCES sources(course_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_fragments_course ON fragments(course_id, position);
CREATE INDEX IF NOT EXISTS idx_fragments_source ON fragments(course_id, source_id);

CREATE TABLE IF NOT EXISTS threads (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  claim TEXT NOT NULL DEFAULT '',
  open_json TEXT NOT NULL DEFAULT '[]',
  created INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  case_no INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS thread_fragments (
  thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  fragment_id TEXT NOT NULL REFERENCES fragments(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT '',
  why TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (thread_id, fragment_id)
);
CREATE INDEX IF NOT EXISTS idx_thread_fragments_fragment ON thread_fragments(fragment_id);

CREATE TABLE IF NOT EXISTS debates (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  created INTEGER NOT NULL DEFAULT 0,
  rounds_json TEXT NOT NULL DEFAULT '[]',
  outcome TEXT NOT NULL DEFAULT '',
  boosts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_debates_thread ON debates(thread_id, created DESC);

-- 离线写去重台账（openspec offline-mode，design D6）：X-Op-Id 命中的写操作直接回放 response。
-- 每用户库独立建表；不在备份导出面（exportBackup 走 workspace 投影），旧版本实现打开带此表的库不受影响。
CREATE TABLE IF NOT EXISTS op_ledger (
  op_id TEXT PRIMARY KEY,
  route TEXT NOT NULL DEFAULT '',
  response TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL DEFAULT 0
);

-- 进步里程碑服务端真值表（openspec milestone-streak，design D1）：键固定三种
-- first-thread-close / first-court-win / first-revival，ref_id 指向达成事件的线程或考点。
-- 全部写入走 INSERT OR IGNORE——首达时刻 at_ms 一经写下永不改写（“历史发生过”语义，回退不删）。
-- 备份导出面逐字携带投影 milestones（对抗评审 BE-1：换手机还原不虚缺），导入先落原值再重放补漏；
-- 旧导入端忽略未知键。存量库由 Store.init 建表即落地、零迁移；启用重放以 meta 哨兵
-- milestones_backfill_done 保证每库只跑一次（BE-7）。
CREATE TABLE IF NOT EXISTS milestones (
  key TEXT PRIMARY KEY,
  ref_id TEXT,
  at_ms INTEGER
);
