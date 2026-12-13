use std::{fs, path::PathBuf, time::Duration};

use rusqlite::{Connection, Row, TransactionBehavior, params};
use serde::{Deserialize, Serialize};
use tauri::{State, async_runtime::spawn_blocking};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use uuid::Uuid;

const MAX_TASKS_PER_SUBMISSION: usize = 100;
const MAX_TASK_BYTES: usize = 64 * 1024;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TaskInput {
    content_markdown: String,
    completed: bool,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Task {
    id: String,
    content_markdown: String,
    completed: bool,
    note_markdown: String,
    parent_id: Option<String>,
}

#[derive(Clone)]
pub(crate) struct TaskStore(pub PathBuf);

impl TaskStore {
    async fn run<T: Send + 'static>(
        &self,
        operation: impl FnOnce(&mut Connection) -> Result<T, &'static str> + Send + 'static,
    ) -> Result<T, &'static str> {
        let store = self.clone();
        spawn_blocking(move || operation(&mut store.open()?))
            .await
            .map_err(|_| "database_error")?
    }

    fn open(&self) -> Result<Connection, &'static str> {
        fs::create_dir_all(&self.0).map_err(|_| "database_error")?;
        let mut connection =
            database(Connection::open(self.0.join("desktop_micro_notes.sqlite3")))?;
        database(connection.busy_timeout(Duration::from_secs(5)))?;
        database(connection.pragma_update(None, "foreign_keys", true))?;
        migrate(&mut connection)?;
        Ok(connection)
    }
}

fn database<T>(result: rusqlite::Result<T>) -> Result<T, &'static str> {
    result.map_err(|_| "database_error")
}

fn migrate(connection: &mut Connection) -> Result<(), &'static str> {
    const CURRENT_VERSION: i32 = 2;
    fn version(connection: &Connection) -> Result<i32, &'static str> {
        database(connection.pragma_query_value(None, "user_version", |row| row.get(0)))
    }

    if version(connection)? == CURRENT_VERSION {
        return Ok(());
    }

    let transaction =
        database(connection.transaction_with_behavior(TransactionBehavior::Immediate))?;
    let version = version(&transaction)?;
    if !(0..=CURRENT_VERSION).contains(&version) {
        return Err("database_version_unsupported");
    }
    if version == 0 {
        database(transaction.execute_batch(include_str!("../migrations/001_tasks.sql")))?;
    }
    if version < CURRENT_VERSION {
        database(transaction.execute_batch(include_str!("../migrations/002_subtasks.sql")))?;
        database(transaction.pragma_update(None, "user_version", CURRENT_VERSION))?;
    }
    database(transaction.commit())
}

fn read_task(row: &Row<'_>) -> rusqlite::Result<Task> {
    Ok(Task {
        id: row.get(0)?,
        content_markdown: row.get(1)?,
        completed: row.get(2)?,
        note_markdown: row.get(3)?,
        parent_id: row.get(4)?,
    })
}

fn timestamp() -> Result<String, &'static str> {
    OffsetDateTime::now_utc()
        .format(&Rfc3339)
        .map_err(|_| "database_error")
}

fn list(connection: &Connection) -> Result<Vec<Task>, &'static str> {
    let mut statement = database(connection.prepare(
        "SELECT id, content_md, is_completed, note_md, parent_id FROM tasks
         WHERE deleted_at IS NULL
         ORDER BY parent_id IS NOT NULL, CASE WHEN parent_id IS NULL THEN -rowid ELSE rowid END",
    ))?;
    let rows = database(statement.query_map([], read_task))?;
    database(rows.collect())
}

fn create(
    connection: &mut Connection,
    mut inputs: Vec<TaskInput>,
    parent_id: Option<String>,
) -> Result<Vec<Task>, &'static str> {
    if inputs.is_empty()
        || inputs.len() > MAX_TASKS_PER_SUBMISSION
        || inputs.iter().any(|task| {
            task.content_markdown.trim().is_empty() || task.content_markdown.len() > MAX_TASK_BYTES
        })
    {
        return Err("invalid_tasks");
    }

    let now = timestamp()?;
    let transaction =
        database(connection.transaction_with_behavior(TransactionBehavior::Immediate))?;
    if let Some(id) = &parent_id {
        let exists = database(transaction.query_row(
            "SELECT EXISTS(
                SELECT 1 FROM tasks WHERE id = ?1 AND parent_id IS NULL AND deleted_at IS NULL
             )",
            [id],
            |row| row.get::<_, bool>(0),
        ))?;
        if !exists {
            return Err("parent_task_not_found");
        }
    }
    let mut tasks = Vec::with_capacity(inputs.len());
    if parent_id.is_none() {
        inputs.reverse();
    }
    {
        let mut insert = database(transaction.prepare(
            "INSERT INTO tasks
             (id, content_md, is_completed, created_at, updated_at, completed_at, parent_id)
             VALUES (?1, ?2, ?3, ?4, ?4, CASE WHEN ?3 THEN ?4 END, ?5)",
        ))?;
        for input in inputs {
            let task = Task {
                id: Uuid::new_v4().to_string(),
                content_markdown: input.content_markdown,
                completed: input.completed,
                note_markdown: String::new(),
                parent_id: parent_id.clone(),
            };
            database(insert.execute(params![
                task.id,
                task.content_markdown,
                task.completed,
                now,
                task.parent_id
            ]))?;
            tasks.push(task);
        }
    }
    database(transaction.commit())?;
    if parent_id.is_none() {
        tasks.reverse();
    }
    Ok(tasks)
}

fn set_completed(connection: &Connection, id: &str, completed: bool) -> Result<Task, &'static str> {
    match connection.query_row(
        "UPDATE tasks SET
           updated_at = CASE WHEN is_completed = ?2 THEN updated_at ELSE ?3 END,
           completed_at = CASE WHEN ?2 THEN COALESCE(completed_at, ?3) END,
           is_completed = ?2
         WHERE id = ?1 AND deleted_at IS NULL
         RETURNING id, content_md, is_completed, note_md, parent_id",
        params![id, completed, timestamp()?],
        read_task,
    ) {
        Ok(task) => Ok(task),
        Err(rusqlite::Error::QueryReturnedNoRows) => Err("task_not_found"),
        Err(_) => Err("database_error"),
    }
}

fn update_note(
    connection: &Connection,
    id: &str,
    mut note_markdown: String,
) -> Result<String, &'static str> {
    if note_markdown.len() > MAX_TASK_BYTES {
        return Err("invalid_note");
    }
    if note_markdown.trim().is_empty() {
        note_markdown.clear();
    }
    let changed = database(connection.execute(
        "UPDATE tasks SET note_md = ?2, updated_at = ?3 WHERE id = ?1 AND deleted_at IS NULL",
        params![id, note_markdown, timestamp()?],
    ))?;
    if changed == 0 {
        return Err("task_not_found");
    }
    Ok(note_markdown)
}

#[tauri::command]
pub(crate) async fn list_tasks(store: State<'_, TaskStore>) -> Result<Vec<Task>, &'static str> {
    store.run(|connection| list(connection)).await
}

#[tauri::command]
pub(crate) async fn create_tasks(
    store: State<'_, TaskStore>,
    tasks: Vec<TaskInput>,
) -> Result<Vec<Task>, &'static str> {
    store
        .run(|connection| create(connection, tasks, None))
        .await
}

#[tauri::command]
pub(crate) async fn create_subtask(
    store: State<'_, TaskStore>,
    parent_id: String,
    content_markdown: String,
) -> Result<Task, &'static str> {
    store
        .run(move |connection| {
            let input = TaskInput {
                content_markdown,
                completed: false,
            };
            create(connection, vec![input], Some(parent_id))?
                .pop()
                .ok_or("database_error")
        })
        .await
}

#[tauri::command]
pub(crate) async fn update_task_note(
    store: State<'_, TaskStore>,
    id: String,
    note_markdown: String,
) -> Result<String, &'static str> {
    store
        .run(move |connection| update_note(connection, &id, note_markdown))
        .await
}

#[tauri::command]
pub(crate) async fn set_task_completed(
    store: State<'_, TaskStore>,
    id: String,
    completed: bool,
) -> Result<Task, &'static str> {
    store
        .run(move |connection| set_completed(connection, &id, completed))
        .await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(content: &str) -> TaskInput {
        TaskInput {
            content_markdown: content.to_owned(),
            completed: false,
        }
    }

    #[test]
    fn preserves_batch_order_and_completion_across_reopen() {
        let path = std::env::temp_dir().join(format!("notos-tasks-{}", Uuid::new_v4()));
        let store = TaskStore(path.clone());
        let mut connection = store.open().unwrap();
        let mut tasks =
            create(&mut connection, vec![input("first"), input("second")], None).unwrap();

        let completed = set_completed(&connection, &tasks[0].id, true).unwrap();
        assert!(completed.completed);
        tasks[0] = completed;
        drop(connection);

        let reopened = store.open().unwrap();
        assert_eq!(list(&reopened).unwrap(), tasks);
        let reopened_task = set_completed(&reopened, &tasks[0].id, false).unwrap();
        assert!(!reopened_task.completed);
        let completed_at: Option<String> = reopened
            .query_row(
                "SELECT completed_at FROM tasks WHERE id = ?",
                [&reopened_task.id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(completed_at, None);
        drop(reopened);
        fs::remove_dir_all(path).unwrap();
    }

    #[test]
    fn rejects_an_invalid_batch_before_any_rows_are_inserted() {
        let mut connection = Connection::open_in_memory().unwrap();
        migrate(&mut connection).unwrap();
        assert_eq!(
            create(&mut connection, vec![input("valid"), input(" ")], None),
            Err("invalid_tasks"),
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
             VALUES ('original', 'Existing task', 'Old note', 1, 'original', 'original');",
            )
            .unwrap();
        migrate(&mut connection).unwrap();
        let original = list(&connection).unwrap().pop().unwrap();
        assert!(original.completed);
        assert_eq!(original.note_markdown, "Old note");
        assert_eq!(original.parent_id, None);

        let parent_id = Some(original.id.clone());
        let children = create(
            &mut connection,
            vec![input("First"), input("Second")],
            parent_id,
        )
        .unwrap();
        assert_eq!(children[0].parent_id.as_deref(), Some(original.id.as_str()));
        update_note(&connection, &children[0].id, "**Child note**".into()).unwrap();
        let tasks = list(&connection).unwrap();
        assert_eq!(tasks[0].note_markdown, "Old note");
        assert_eq!(tasks[1].id, children[0].id);
        assert_eq!(tasks[1].note_markdown, "**Child note**");
        assert!(!tasks[1].completed);
        assert_eq!(tasks[2].id, children[1].id);
        assert_eq!(
            create(
                &mut connection,
                vec![input("Nested")],
                Some(children[0].id.clone())
            ),
            Err("parent_task_not_found"),
        );
        assert_eq!(
            update_note(&connection, &children[0].id, "  ".into()),
            Ok(String::new())
        );
    }
}
