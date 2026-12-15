use std::{fs, path::PathBuf, time::Duration};

use rusqlite::{Connection, OptionalExtension, Row, TransactionBehavior, params};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State, async_runtime::spawn_blocking};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use uuid::Uuid;

pub(crate) mod content;
pub(crate) mod notes;
pub(crate) mod schedule;

const MAX_TASK_BYTES: usize = 64 * 1024;
const TASK_COLUMNS: &str = "id, title, is_completed, note_md, parent_id, category, deleted_at IS NOT NULL, content_md <> '', today_order";

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Category {
    Daily,
    Other,
}

impl Category {
    fn as_str(self) -> &'static str {
        match self {
            Self::Daily => "daily",
            Self::Other => "other",
        }
    }
}

fn read_category(value: &str) -> rusqlite::Result<Category> {
    match value {
        "daily" => Ok(Category::Daily),
        "other" => Ok(Category::Other),
        _ => Err(rusqlite::Error::InvalidQuery),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TaskInput {
    title: String,
    content_markdown: String,
    images: Vec<content::Image>,
}

impl TaskInput {
    fn titled(title: String) -> Self {
        Self {
            title,
            content_markdown: String::new(),
            images: Vec::new(),
        }
    }
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Task {
    id: String,
    title: String,
    completed: bool,
    note_markdown: String,
    parent_id: Option<String>,
    category: Category,
    cancelled: bool,
    has_content: bool,
    today_order: i64,
}

#[derive(Clone)]
pub(crate) struct TaskStore(pub PathBuf);

impl TaskStore {
    async fn mutate<T: Send + 'static>(
        &self,
        app: &AppHandle,
        operation: impl FnOnce(&mut Connection) -> Result<T, &'static str> + Send + 'static,
    ) -> Result<T, &'static str> {
        let (result, changed) = self
            .run(move |connection| {
                let before = connection.total_changes();
                let result = operation(connection)?;
                Ok((result, connection.total_changes() != before))
            })
            .await?;
        if changed {
            crate::task_changes::changed(app);
        }
        Ok(result)
    }

    pub(crate) async fn run<T: Send + 'static>(
        &self,
        operation: impl FnOnce(&mut Connection) -> Result<T, &'static str> + Send + 'static,
    ) -> Result<T, &'static str> {
        let store = self.clone();
        spawn_blocking(move || operation(&mut store.open()?))
            .await
            .map_err(|_| "database_error")?
    }

    pub(crate) fn open(&self) -> Result<Connection, &'static str> {
        fs::create_dir_all(&self.0).map_err(|_| "database_error")?;
        let mut connection =
            database(Connection::open(self.0.join("desktop_micro_notes.sqlite3")))?;
        database(connection.busy_timeout(Duration::from_secs(5)))?;
        database(connection.pragma_update(None, "foreign_keys", true))?;
        migrate(&mut connection)?;
        Ok(connection)
    }
}

pub(crate) fn database<T>(result: rusqlite::Result<T>) -> Result<T, &'static str> {
    result.map_err(|_| "database_error")
}

pub(crate) fn migrate(connection: &mut Connection) -> Result<(), &'static str> {
    const CURRENT_VERSION: i32 = 6;
    fn version(connection: &Connection) -> Result<i32, &'static str> {
        database(connection.pragma_query_value(None, "user_version", |row| row.get(0)))
    }

    let transaction =
        database(connection.transaction_with_behavior(TransactionBehavior::Immediate))?;
    let version = version(&transaction)?;
    if !(0..=CURRENT_VERSION).contains(&version) {
        return Err("database_version_unsupported");
    }
    let has_column = |name: &str| -> Result<bool, &'static str> {
        let mut statement = database(transaction.prepare("PRAGMA table_info(tasks)"))?;
        let rows = database(statement.query_map([], |row| row.get::<_, String>(1)))?;
        Ok(database(rows.collect::<rusqlite::Result<Vec<_>>>())?
            .iter()
            .any(|column| column == name))
    };

    if version == 0 && !has_column("content_md")? {
        database(transaction.execute_batch(include_str!("../migrations/001_tasks.sql")))?;
    }
    if !has_column("parent_id")? {
        database(transaction.execute_batch(include_str!("../migrations/002_subtasks.sql")))?;
    }
    if !has_column("category")? {
        database(transaction.execute_batch(include_str!("../migrations/003_task_schedule.sql")))?;
    }
    if !has_column("title")? {
        database(transaction.execute_batch(include_str!("../migrations/004_task_content.sql")))?;
    }
    if !has_column("today_order")? {
        database(transaction.execute_batch(include_str!("../migrations/005_today_order.sql")))?;
    }
    let has_preferences = database(transaction.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'preferences')",
        [],
        |row| row.get::<_, bool>(0),
    ))?;
    if !has_preferences {
        database(transaction.execute_batch(include_str!("../migrations/006_preferences.sql")))?;
    }
    database(transaction.pragma_update(None, "user_version", CURRENT_VERSION))?;
    database(transaction.commit())
}

fn read_task(row: &Row<'_>) -> rusqlite::Result<Task> {
    Ok(Task {
        id: row.get(0)?,
        title: row.get(1)?,
        completed: row.get(2)?,
        note_markdown: row.get(3)?,
        parent_id: row.get(4)?,
        category: read_category(&row.get::<_, String>(5)?)?,
        cancelled: row.get(6)?,
        has_content: row.get(7)?,
        today_order: row.get(8)?,
    })
}

fn timestamp() -> Result<String, &'static str> {
    OffsetDateTime::now_utc()
        .format(&Rfc3339)
        .map_err(|_| "database_error")
}

fn task_title(title: &str) -> Result<&str, &'static str> {
    let title = title.trim();
    if title.is_empty() || title.chars().count() > 120 || title.contains(['\n', '\r']) {
        return Err("invalid_task");
    }
    Ok(title)
}

fn markdown<'a>(value: &'a str, error: &'static str) -> Result<&'a str, &'static str> {
    if value.len() > MAX_TASK_BYTES {
        return Err(error);
    }
    Ok(if value.trim().is_empty() { "" } else { value })
}

fn create(
    connection: &mut Connection,
    input: TaskInput,
    parent_id: Option<String>,
    category: Category,
) -> Result<Task, &'static str> {
    let transaction =
        database(connection.transaction_with_behavior(TransactionBehavior::Immediate))?;
    let task = insert_task(&transaction, input, parent_id, category, "")?;
    database(transaction.commit())?;
    Ok(task)
}

fn insert_task(
    transaction: &rusqlite::Transaction<'_>,
    input: TaskInput,
    parent_id: Option<String>,
    category: Category,
    note: &str,
) -> Result<Task, &'static str> {
    let title = task_title(&input.title)?;
    let body = markdown(&input.content_markdown, "invalid_task")?;
    let note = markdown(note, "invalid_note")?;
    let now = timestamp()?;
    let category = match &parent_id {
        Some(id) => database(transaction.query_row(
            "SELECT category FROM tasks WHERE id = ?1 AND parent_id IS NULL AND deleted_at IS NULL",
            [id],
            |row| read_category(&row.get::<_, String>(0)?),
        ).optional())?.ok_or("parent_task_not_found")?,
        None => category,
    };
    let (bound, step) = if parent_id.is_none() {
        ("MAX", 1)
    } else {
        ("MIN", -1)
    };
    let order: i64 = database(transaction.query_row(
        &format!(
            "SELECT COALESCE({bound}(sort_order), 0) FROM tasks
                  WHERE category = ?1 AND parent_id IS ?2 AND deleted_at IS NULL"
        ),
        params![category.as_str(), parent_id],
        |row| row.get(0),
    ))?;
    let today_order = database(transaction.query_row(
        "SELECT COALESCE(MAX(today_order), 0) + 1 FROM tasks WHERE deleted_at IS NULL",
        [],
        |row| row.get(0),
    ))?;
    let task = Task {
        id: Uuid::new_v4().to_string(),
        title: title.to_owned(),
        completed: false,
        note_markdown: note.to_owned(),
        parent_id,
        category,
        cancelled: false,
        has_content: !body.is_empty(),
        today_order,
    };
    database(transaction.execute(
        "INSERT INTO tasks (id, title, content_md, created_at, updated_at, parent_id, category, sort_order, today_order, note_md)
         VALUES (?1, ?2, ?3, ?4, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![task.id, task.title, body, now, task.parent_id, category.as_str(), order + step, today_order, note],
    ))?;
    content::save_images(transaction, &task.id, input.images)?;
    Ok(task)
}

fn set_completed(connection: &Connection, id: &str, completed: bool) -> Result<(), &'static str> {
    let changed = database(connection.execute(
        "UPDATE tasks SET
           updated_at = CASE WHEN is_completed = ?2 THEN updated_at ELSE ?3 END,
           completed_at = CASE WHEN ?2 THEN COALESCE(completed_at, ?3) END,
           is_completed = ?2
         WHERE id = ?1 AND category = 'other' AND deleted_at IS NULL",
        params![id, completed, timestamp()?],
    ))?;
    if changed == 0 {
        return Err("task_not_found");
    }
    Ok(())
}

fn update_note(
    connection: &Connection,
    id: &str,
    note_markdown: String,
) -> Result<String, &'static str> {
    let note_markdown = markdown(&note_markdown, "invalid_note")?;
    let changed = database(connection.execute(
        "UPDATE tasks SET note_md = ?2, updated_at = ?3 WHERE id = ?1 AND deleted_at IS NULL",
        params![id, note_markdown, timestamp()?],
    ))?;
    if changed == 0 {
        return Err("task_not_found");
    }
    Ok(note_markdown.to_owned())
}

#[tauri::command]
pub(crate) async fn create_task(
    app: AppHandle,
    store: State<'_, TaskStore>,
    task: TaskInput,
    category: Category,
) -> Result<(), &'static str> {
    store
        .mutate(&app, move |connection| {
            create(connection, task, None, category).map(|_| ())
        })
        .await
}

#[tauri::command]
pub(crate) async fn create_subtask(
    app: AppHandle,
    store: State<'_, TaskStore>,
    parent_id: String,
    title: String,
) -> Result<(), &'static str> {
    store
        .mutate(&app, move |connection| {
            create(
                connection,
                TaskInput::titled(title),
                Some(parent_id),
                Category::Other,
            )
            .map(|_| ())
        })
        .await
}

#[tauri::command]
pub(crate) async fn update_task_note(
    app: AppHandle,
    store: State<'_, TaskStore>,
    id: String,
    note_markdown: String,
) -> Result<String, &'static str> {
    store
        .mutate(&app, move |connection| {
            update_note(connection, &id, note_markdown)
        })
        .await
}

#[cfg(test)]
mod tests {
    use super::schedule::list;
    use super::*;

    fn input(content: &str) -> TaskInput {
        TaskInput::titled(content.to_owned())
    }

    #[test]
    fn preserves_order_and_completion_across_reopen() {
        let path = std::env::temp_dir().join(format!("notos-tasks-{}", Uuid::new_v4()));
        let store = TaskStore(path.clone());
        let mut connection = store.open().unwrap();
        let older = create(&mut connection, input("older"), None, Category::Other).unwrap();
        let newer = create(&mut connection, input("newer"), None, Category::Other).unwrap();
        let mut tasks = vec![newer, older];

        set_completed(&connection, &tasks[0].id, true).unwrap();
        tasks[0].completed = true;
        drop(connection);

        let reopened = store.open().unwrap();
        assert_eq!(list(&reopened).unwrap(), tasks);
        set_completed(&reopened, &tasks[0].id, false).unwrap();
        assert!(!list(&reopened).unwrap()[0].completed);
        let completed_at: Option<String> = reopened
            .query_row(
                "SELECT completed_at FROM tasks WHERE id = ?",
                [&tasks[0].id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(completed_at, None);
        drop(reopened);
        fs::remove_dir_all(path).unwrap();
    }

    #[test]
    fn rejects_an_invalid_title_before_any_rows_are_inserted() {
        let mut connection = Connection::open_in_memory().unwrap();
        migrate(&mut connection).unwrap();
        assert_eq!(
            create(&mut connection, input(" "), None, Category::Other),
            Err("invalid_task"),
        );
        assert!(list(&connection).unwrap().is_empty());
    }

    #[test]
    fn migrates_existing_tasks_and_keeps_notes_and_children_independent() {
        let mut connection = Connection::open_in_memory().unwrap();
        connection
            .execute_batch(include_str!("../migrations/001_tasks.sql"))
            .unwrap();
        connection
            .execute_batch(
                "PRAGMA user_version = 1;
             INSERT INTO tasks (id, content_md, note_md, is_completed, created_at, updated_at)
             VALUES ('original', 'Existing task' || char(10) || '**Details**', 'Old note', 1, 'original', 'original');",
            )
            .unwrap();
        migrate(&mut connection).unwrap();
        let original = list(&connection).unwrap().pop().unwrap();
        assert!(original.completed);
        assert_eq!(original.note_markdown, "Old note");
        assert_eq!(original.parent_id, None);
        assert_eq!(original.category, Category::Other);
        assert_eq!(original.title, "Existing task");
        assert!(original.has_content);

        let parent_id = Some(original.id.clone());
        let first = create(
            &mut connection,
            input("First"),
            parent_id.clone(),
            Category::Other,
        )
        .unwrap();
        let second = create(&mut connection, input("Second"), parent_id, Category::Other).unwrap();
        assert_eq!(first.parent_id.as_deref(), Some(original.id.as_str()));
        update_note(&connection, &first.id, "**Child note**".into()).unwrap();
        let tasks = list(&connection).unwrap();
        assert_eq!(tasks[0].note_markdown, "Old note");
        assert_eq!(tasks[1].id, first.id);
        assert_eq!(tasks[1].note_markdown, "**Child note**");
        assert!(!tasks[1].completed);
        assert_eq!(tasks[2].id, second.id);
        assert_eq!(
            create(
                &mut connection,
                input("Nested"),
                Some(first.id.clone()),
                Category::Other
            ),
            Err("parent_task_not_found"),
        );
        assert_eq!(
            update_note(&connection, &first.id, "  ".into()),
            Ok(String::new())
        );
    }

    #[test]
    fn repairs_a_database_with_a_new_version_but_missing_columns() {
        let mut connection = Connection::open_in_memory().unwrap();
        connection
            .execute_batch(
                "CREATE TABLE tasks (
                    id TEXT PRIMARY KEY,
                    content_md TEXT NOT NULL,
                    note_md TEXT NOT NULL DEFAULT '',
                    is_completed INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    completed_at TEXT,
                    sort_order INTEGER NOT NULL DEFAULT 0,
                    deleted_at TEXT
                );
                PRAGMA user_version = 6;",
            )
            .unwrap();
        migrate(&mut connection).unwrap();
        let columns: Vec<String> = connection
            .prepare("PRAGMA table_info(tasks)")
            .unwrap()
            .query_map([], |row| row.get(1))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap();
        assert!(columns.iter().any(|column| column == "title"));
        assert!(columns.iter().any(|column| column == "today_order"));
        assert_eq!(
            connection
                .pragma_query_value(None, "user_version", |row| row.get::<_, i32>(0))
                .unwrap(),
            6
        );
    }
}
