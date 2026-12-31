CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  user_github_id TEXT NOT NULL,
  title_derived TEXT NOT NULL,
  snippet_derived TEXT NOT NULL DEFAULT '',
  ciphertext BLOB NOT NULL,
  iv BLOB NOT NULL,
  key_version INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS notes_user_updated ON notes(user_github_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS note_images (
  id TEXT PRIMARY KEY,
  note_id TEXT NOT NULL,
  user_github_id TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  mime TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE
);