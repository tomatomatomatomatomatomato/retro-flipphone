CREATE TABLE phone_decorations (
  auth_user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(auth_user_id),
  decoration_json TEXT NOT NULL CHECK (
    length(CAST(decoration_json AS BLOB)) <= 32768 AND json_valid(decoration_json)
  ),
  revision INTEGER NOT NULL CHECK (typeof(revision) = 'integer' AND revision > 0),
  saved_at TEXT NOT NULL
);
