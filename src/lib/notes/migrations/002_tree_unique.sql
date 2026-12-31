CREATE UNIQUE INDEX IF NOT EXISTS notes_user_folder_title_ci
  ON notes(user_github_id, folder_id, lower(title));
