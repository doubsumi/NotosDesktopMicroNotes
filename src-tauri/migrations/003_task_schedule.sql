ALTER TABLE tasks ADD COLUMN category TEXT NOT NULL DEFAULT 'other'
    CHECK (category IN ('daily', 'other'));

UPDATE tasks SET sort_order = CASE WHEN parent_id IS NULL THEN rowid ELSE -rowid END;

CREATE TABLE daily_task_log (
    task_id TEXT NOT NULL REFERENCES tasks(id),
    day TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('completed', 'skipped')),
    PRIMARY KEY (task_id, day)
);
