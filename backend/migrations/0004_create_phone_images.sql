CREATE TABLE phone_images (
  id TEXT PRIMARY KEY,
  auth_user_id TEXT NOT NULL,
  content_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('uploading', 'ready', 'deleting')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (auth_user_id) REFERENCES users(auth_user_id)
);

CREATE INDEX phone_images_owner ON phone_images(auth_user_id, state);

CREATE TRIGGER phone_insert_images BEFORE INSERT ON phone_decorations
WHEN EXISTS (
  SELECT 1 FROM json_tree(NEW.decoration_json) AS field
  WHERE (field.key = 'assetId' OR (field.key = 'catalogId' AND field.value GLOB 'upload:*'))
    AND NOT EXISTS (
      SELECT 1 FROM phone_images
      WHERE id = CASE field.key WHEN 'assetId' THEN field.value ELSE substr(field.value, 8) END
        AND auth_user_id = NEW.auth_user_id AND state = 'ready'
    )
)
BEGIN
  SELECT RAISE(ABORT, 'INVALID_PHONE_IMAGE');
END;

CREATE TRIGGER phone_update_images BEFORE UPDATE OF decoration_json ON phone_decorations
WHEN EXISTS (
  SELECT 1 FROM json_tree(NEW.decoration_json) AS field
  WHERE (field.key = 'assetId' OR (field.key = 'catalogId' AND field.value GLOB 'upload:*'))
    AND NOT EXISTS (
      SELECT 1 FROM phone_images
      WHERE id = CASE field.key WHEN 'assetId' THEN field.value ELSE substr(field.value, 8) END
        AND auth_user_id = NEW.auth_user_id AND state = 'ready'
    )
)
BEGIN
  SELECT RAISE(ABORT, 'INVALID_PHONE_IMAGE');
END;
