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
        migrate(&mut connection)?;
        Ok(connection)
    }
}

fn database<T>(result: rusqlite::Result<T>) -> Result<T, &'static str> {
    result.map_err(|_| "database_error")
}

fn migrate(connection: &mut Connection) -> Result<(), &'static str> {
    fn version(connection: &Connection) -> Result<i32, &'static str> {
        database(connection.pragma_query_value(None, "user_version", |row| row.get(0)))
    }

    if version(connection)? == 1 {
        return Ok(());
    }

    let transaction =
        database(connection.transaction_with_behavior(TransactionBehavior::Immediate))?;
    match version(&transaction)? {
        0 => {
            database(transaction.execute_batch(include_str!("../migrations/001_tasks.sql")))?;
            database(transaction.pragma_update(None, "user_version", 1))?;
        }
        1 => {}
        _ => return Err("database_version_unsupported"),
    }
    database(transaction.commit())
}

fn read_task(row: &Row<'_>) -> rusqlite::Result<Task> {
    Ok(Task {
        id: row.get(0)?,
        content_markdown: row.get(1)?,
        completed: row.get(2)?,
    })
}

fn timestamp() -> Result<String, &'static str> {
    OffsetDateTime::now_utc()
        .format(&Rfc3339)
        .map_err(|_| "database_error")
}

fn list(connection: &Connection) -> Result<Vec<Task>, &'static str> {
    let mut statement = database(connection.prepare(
        "SELECT id, content_md, is_completed FROM tasks
         WHERE deleted_at IS NULL ORDER BY rowid DESC",
    ))?;
    let rows = database(statement.query_map([], read_task))?;
    database(rows.collect())
}

fn create(connection: &mut Connection, inputs: Vec<TaskInput>) -> Result<Vec<Task>, &'static str> {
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
    let mut tasks = Vec::with_capacity(inputs.len());
    {
        let mut insert = database(transaction.prepare(
            "INSERT INTO tasks (id, content_md, is_completed, created_at, updated_at, completed_at)
             VALUES (?1, ?2, ?3, ?4, ?4, CASE WHEN ?3 THEN ?4 END)",
        ))?;
        for input in inputs.into_iter().rev() {
            let task = Task {
                id: Uuid::new_v4().to_string(),
                content_markdown: input.content_markdown,
                completed: input.completed,
            };
            database(insert.execute(params![task.id, task.content_markdown, task.completed, now]))?;
            tasks.push(task);
        }
    }
    database(transaction.commit())?;
    tasks.reverse();
    Ok(tasks)
}

fn set_completed(connection: &Connection, id: &str, completed: bool) -> Result<Task, &'static str> {
    match connection.query_row(
        "UPDATE tasks SET
           updated_at = CASE WHEN is_completed = ?2 THEN updated_at ELSE ?3 END,
           completed_at = CASE WHEN ?2 THEN COALESCE(completed_at, ?3) END,
           is_completed = ?2
         WHERE id = ?1 AND deleted_at IS NULL
         RETURNING id, content_md, is_completed",
        params![id, completed, timestamp()?],
        read_task,
    ) {
        Ok(task) => Ok(task),
        Err(rusqlite::Error::QueryReturnedNoRows) => Err("task_not_found"),
        Err(_) => Err("database_error"),
    }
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
    store.run(|connection| create(connection, tasks)).await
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
        let mut tasks = create(&mut connection, vec![input("first"), input("second")]).unwrap();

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
            create(&mut connection, vec![input("valid"), input(" ")]),
            Err("invalid_tasks"),
        );
        assert!(list(&connection).unwrap().is_empty());
    }
}
