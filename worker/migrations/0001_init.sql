CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE devices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  report_key_hash TEXT NOT NULL,
  last_seen_at TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE clock_records (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  device_id TEXT,
  date TEXT NOT NULL,
  slot TEXT NOT NULL CHECK (slot IN ('morning', 'evening')),
  source TEXT NOT NULL CHECK (source IN ('autojs', 'manual')),
  status TEXT NOT NULL CHECK (status IN ('success', 'already_done', 'skipped_non_workday', 'failed')),
  occurred_at TEXT NOT NULL,
  reason TEXT,
  note TEXT,
  script_version TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, date, slot),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (device_id) REFERENCES devices(id)
);

CREATE TABLE execution_logs (
  id TEXT PRIMARY KEY,
  record_id TEXT NOT NULL,
  device_id TEXT,
  level TEXT NOT NULL CHECK (level IN ('info', 'warn', 'error')),
  step TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (record_id) REFERENCES clock_records(id),
  FOREIGN KEY (device_id) REFERENCES devices(id)
);

CREATE TABLE manual_adjustments (
  id TEXT PRIMARY KEY,
  record_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  old_status TEXT CHECK (old_status IS NULL OR old_status IN ('success', 'already_done', 'skipped_non_workday', 'failed')),
  new_status TEXT NOT NULL CHECK (new_status IN ('success', 'already_done', 'skipped_non_workday', 'failed')),
  note TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (record_id) REFERENCES clock_records(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE INDEX idx_clock_records_user_date ON clock_records(user_id, date);
CREATE INDEX idx_execution_logs_record ON execution_logs(record_id, created_at);
CREATE INDEX idx_devices_user_enabled ON devices(user_id, enabled);
