ALTER TABLE tasks ADD COLUMN title TEXT NOT NULL DEFAULT '';

WITH legacy AS (
    SELECT id, ltrim(content_md, char(9) || char(10) || char(13) || ' ') AS body
    FROM tasks
)
UPDATE tasks
SET title = COALESCE(NULLIF(substr(trim(
    substr(legacy.body, 1, instr(legacy.body || char(10), char(10)) - 1),
    char(9) || char(13) || ' '
), 1, 120), ''), '未命名任务')
FROM legacy
WHERE tasks.id = legacy.id;

CREATE TABLE task_images (
    task_id TEXT NOT NULL REFERENCES tasks(id),
    image_id INTEGER NOT NULL,
    mime_type TEXT NOT NULL,
    image_data BLOB NOT NULL,
    PRIMARY KEY (task_id, image_id)
);
