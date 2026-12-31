CREATE TABLE IF NOT EXISTS folders (
  id TEXT PRIMARY KEY,
  user_github_id TEXT NOT NULL,
  parent_id TEXT,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (parent_id) REFERENCES folders(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS folders_user_parent ON folders(user_github_id, parent_id);
CREATE UNIQUE INDEX IF NOT EXISTS folders_user_parent_name_ci
  ON folders(user_github_id, parent_id, lower(name));
