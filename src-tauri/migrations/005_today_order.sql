ALTER TABLE tasks ADD COLUMN today_order INTEGER NOT NULL DEFAULT 0;

WITH ordering AS (
    SELECT id, row_number() OVER (
        ORDER BY category = 'daily', parent_id IS NULL, sort_order, rowid
    ) AS position
    FROM tasks
)
UPDATE tasks SET today_order = ordering.position
FROM ordering
WHERE tasks.id = ordering.id;
