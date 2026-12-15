use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};

use super::{
    Category, TASK_COLUMNS, Task, TaskStore, database, read_category, read_task, set_completed,
    timestamp,
};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TaskSnapshot {
    day: String,
    tasks: Vec<Task>,
    daily_events: Vec<DailyEvent>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DailyEvent {
    task_id: String,
    day: String,
    status: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum TaskAction {
    Complete,
    Reopen,
    Cancel,
    Retire,
}

pub(super) fn local_day(connection: &Connection) -> Result<String, &'static str> {
    database(connection.query_row("SELECT date('now', 'localtime')", [], |row| row.get(0)))
}

pub(super) fn set_daily_status(
    connection: &Connection,
    id: &str,
    day: &str,
    status: &str,
) -> Result<(), &'static str> {
    database(connection.execute(
        "INSERT INTO daily_task_log (task_id, day, status) VALUES (?1, ?2, ?3)
         ON CONFLICT (task_id, day) DO UPDATE SET status = excluded.status",
        params![id, day, status],
    ))?;
    Ok(())
}

pub(super) fn list(connection: &Connection) -> Result<Vec<Task>, &'static str> {
    let mut statement = database(connection.prepare(&format!(
        "SELECT {TASK_COLUMNS} FROM tasks
         WHERE deleted_at IS NULL OR (category = 'daily' AND EXISTS (
             SELECT 1 FROM daily_task_log WHERE task_id = tasks.id AND status = 'completed'
         ))
         ORDER BY parent_id IS NOT NULL, sort_order DESC, rowid DESC"
    )))?;
    let rows = database(statement.query_map([], read_task))?;
    database(rows.collect())
}

fn snapshot(connection: &mut Connection) -> Result<TaskSnapshot, &'static str> {
    let transaction = database(connection.transaction())?;
    let day = local_day(&transaction)?;
    let tasks = list(&transaction)?;
    let daily_events = {
        let mut statement = database(transaction.prepare(
            "SELECT task_id, day, status FROM daily_task_log
             WHERE status = 'completed' OR day = ?1 ORDER BY day DESC",
        ))?;
        let rows = database(statement.query_map([&day], |row| {
            Ok(DailyEvent {
                task_id: row.get(0)?,
                day: row.get(1)?,
                status: row.get(2)?,
            })
        }))?;
        database(rows.collect())?
    };
    database(transaction.commit())?;
    Ok(TaskSnapshot {
        day,
        tasks,
        daily_events,
    })
}

fn apply_action(
    connection: &mut Connection,
    id: &str,
    action: TaskAction,
    history_day: Option<String>,
) -> Result<(), &'static str> {
    let transaction =
        database(connection.transaction_with_behavior(TransactionBehavior::Immediate))?;
    let (category, cancelled) = database(
        transaction
            .query_row(
                "SELECT category, deleted_at IS NOT NULL FROM tasks WHERE id = ?1",
                [id],
                |row| {
                    Ok((
                        read_category(&row.get::<_, String>(0)?)?,
                        row.get::<_, bool>(1)?,
                    ))
                },
            )
            .optional(),
    )?
    .ok_or("task_not_found")?;
    if cancelled && !matches!((category, &action), (Category::Daily, TaskAction::Reopen)) {
        return Err("task_not_found");
    }

    match (category, action) {
        (Category::Daily, TaskAction::Complete) => {
            set_daily_status(&transaction, id, &local_day(&transaction)?, "completed")?
        }
        (_, TaskAction::Cancel) => {
            set_daily_status(&transaction, id, &local_day(&transaction)?, "skipped")?
        }
        (Category::Daily, TaskAction::Reopen) => {
            let day = history_day.ok_or("invalid_task_action")?;
            let changed = database(transaction.execute(
                "DELETE FROM daily_task_log WHERE task_id = ?1 AND day = ?2 AND status = 'completed'",
                params![id, day],
            ))?;
            if changed == 0 {
                return Err("task_not_found");
            }
        }
        (Category::Other, TaskAction::Complete) => set_completed(&transaction, id, true)?,
        (Category::Other, TaskAction::Reopen) => set_completed(&transaction, id, false)?,
        (_, TaskAction::Retire) => retire(&transaction, id)?,
    }
    database(transaction.commit())
}

pub(super) fn retire(connection: &Connection, id: &str) -> Result<(), &'static str> {
    database(connection.execute(
        "UPDATE tasks SET deleted_at = ?2, updated_at = ?2
         WHERE deleted_at IS NULL AND (id = ?1 OR parent_id = ?1)",
        params![id, timestamp()?],
    ))?;
    Ok(())
}

fn reorder(
    connection: &mut Connection,
    id: &str,
    target_id: &str,
    after: bool,
    today: bool,
) -> Result<(), &'static str> {
    if id == target_id {
        return Ok(());
    }
    let transaction =
        database(connection.transaction_with_behavior(TransactionBehavior::Immediate))?;
    let mut ids = {
        let sql = if today {
            "SELECT candidate.id FROM tasks AS candidate
             WHERE candidate.deleted_at IS NULL AND EXISTS (
                 SELECT 1 FROM tasks WHERE id = ?1 AND deleted_at IS NULL
             )
             ORDER BY candidate.today_order DESC, candidate.rowid DESC"
        } else {
            "SELECT sibling.id FROM tasks AS source JOIN tasks AS sibling
             ON sibling.category = source.category AND sibling.parent_id IS source.parent_id
             WHERE source.id = ?1 AND source.deleted_at IS NULL AND sibling.deleted_at IS NULL
             ORDER BY sibling.sort_order DESC, sibling.rowid DESC"
        };
        let mut statement = database(transaction.prepare(sql))?;
        let rows = database(statement.query_map([id], |row| row.get::<_, String>(0)))?;
        database(rows.collect::<rusqlite::Result<Vec<_>>>())?
    };
    let source = ids
        .iter()
        .position(|item| item == id)
        .ok_or("invalid_task_order")?;
    let moved = ids.remove(source);
    let target = ids
        .iter()
        .position(|item| item == target_id)
        .ok_or("invalid_task_order")?;
    ids.insert(target + usize::from(after), moved);
    {
        let column = if today { "today_order" } else { "sort_order" };
        let mut update = database(
            transaction.prepare(&format!("UPDATE tasks SET {column} = ?2 WHERE id = ?1")),
        )?;
        for (index, id) in ids.iter().rev().enumerate() {
            database(update.execute(params![id, index as i64 + 1]))?;
        }
    }
    database(transaction.commit())
}

#[tauri::command]
pub(crate) async fn list_tasks(store: State<'_, TaskStore>) -> Result<TaskSnapshot, &'static str> {
    store.run(snapshot).await
}

#[tauri::command]
pub(crate) async fn act_on_task(
    app: AppHandle,
    store: State<'_, TaskStore>,
    id: String,
    action: TaskAction,
    history_day: Option<String>,
) -> Result<(), &'static str> {
    store
        .mutate(&app, move |connection| {
            apply_action(connection, &id, action, history_day)
        })
        .await
}

#[tauri::command]
pub(crate) async fn move_task(
    app: AppHandle,
    store: State<'_, TaskStore>,
    id: String,
    target_id: String,
    after: bool,
    today: bool,
) -> Result<(), &'static str> {
    store
        .mutate(&app, move |connection| {
            reorder(connection, &id, &target_id, after, today)
        })
        .await
}

#[cfg(test)]
mod tests {
    use super::super::{TaskInput, create, migrate};
    use super::*;

    fn setup() -> Connection {
        let mut connection = Connection::open_in_memory().unwrap();
        migrate(&mut connection).unwrap();
        connection
    }

    fn add(connection: &mut Connection, category: Category, title: &str) -> String {
        create(connection, TaskInput::titled(title.into()), None, category)
            .unwrap()
            .id
    }

    #[test]
    fn recurring_actions_keep_past_completions_and_only_skip_today() {
        let mut connection = setup();
        let id = add(&mut connection, Category::Daily, "Daily");
        let past_day = "2020-02-01";
        set_daily_status(&connection, &id, past_day, "completed").unwrap();
        apply_action(&mut connection, &id, TaskAction::Cancel, None).unwrap();
        let current = snapshot(&mut connection).unwrap();
        assert!(
            current
                .daily_events
                .iter()
                .any(|event| event.day == current.day && event.status == "skipped")
        );
        assert!(
            current
                .daily_events
                .iter()
                .any(|event| event.day == past_day && event.status == "completed")
        );
        apply_action(&mut connection, &id, TaskAction::Complete, None).unwrap();
        apply_action(
            &mut connection,
            &id,
            TaskAction::Reopen,
            Some(current.day.clone()),
        )
        .unwrap();
        assert_eq!(snapshot(&mut connection).unwrap().daily_events.len(), 1);
        apply_action(&mut connection, &id, TaskAction::Retire, None).unwrap();
        let retired = snapshot(&mut connection).unwrap();
        assert!(retired.tasks[0].cancelled);
        assert_eq!(retired.daily_events[0].day, past_day);
    }

    #[test]
    fn reorders_only_within_the_same_category_and_keeps_new_tasks_on_top() {
        let mut connection = setup();
        let first = add(&mut connection, Category::Daily, "First");
        let second = add(&mut connection, Category::Daily, "Second");
        let other = add(&mut connection, Category::Other, "Other");
        assert_eq!(
            reorder(&mut connection, &first, &other, true, false),
            Err("invalid_task_order")
        );
        reorder(&mut connection, &first, &second, false, false).unwrap();
        let third = add(&mut connection, Category::Daily, "Third");
        let daily: Vec<_> = list(&connection)
            .unwrap()
            .into_iter()
            .filter(|task| task.category == Category::Daily)
            .map(|task| task.id)
            .collect();
        assert_eq!(daily, [third, first, second]);
    }

    #[test]
    fn today_reorders_across_categories_and_skips_other_tasks_without_removing_them() {
        let mut connection = setup();
        let daily = add(&mut connection, Category::Daily, "Daily");
        let other = add(&mut connection, Category::Other, "Other");
        reorder(&mut connection, &daily, &other, false, true).unwrap();
        apply_action(&mut connection, &other, TaskAction::Cancel, None).unwrap();
        let current = snapshot(&mut connection).unwrap();
        let recurring = current.tasks.iter().find(|task| task.id == daily).unwrap();
        let single = current.tasks.iter().find(|task| task.id == other).unwrap();
        assert!(recurring.today_order > single.today_order);
        assert!(!single.cancelled);
        assert!(current.daily_events.iter().any(|event| {
            event.task_id == other && event.day == current.day && event.status == "skipped"
        }));
        apply_action(&mut connection, &other, TaskAction::Retire, None).unwrap();
        assert!(
            !snapshot(&mut connection)
                .unwrap()
                .tasks
                .iter()
                .any(|task| task.id == other)
        );
    }
}
