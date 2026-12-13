CREATE TABLE tasks (
    id TEXT PRIMARY KEY NOT NULL,
    content_md TEXT NOT NULL,
    note_md TEXT NOT NULL DEFAULT '',
    is_completed INTEGER NOT NULL DEFAULT 0 CHECK (is_completed IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    completed_at TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT
);
