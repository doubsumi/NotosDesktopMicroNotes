ALTER TABLE tasks ADD COLUMN parent_id TEXT REFERENCES tasks(id);

CREATE INDEX tasks_parent_id ON tasks(parent_id) WHERE parent_id IS NOT NULL;
