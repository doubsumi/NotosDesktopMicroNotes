use base64::{Engine, engine::general_purpose::STANDARD};
use rusqlite::{Connection, OptionalExtension, Row, TransactionBehavior, params};
use serde::{Deserialize, Serialize};

use super::{
    Category, TaskInput, content, database, insert_task, markdown, read_category, schedule,
    set_completed, task_title, timestamp,
};

const SUMMARY_COLUMNS: &str = "id, title, category, parent_id,
    CASE WHEN category = 'daily' THEN EXISTS (
        SELECT 1 FROM daily_task_log
        WHERE task_id = tasks.id AND day = date('now', 'localtime') AND status = 'completed'
    ) ELSE is_completed END,
    content_md <> '', updated_at";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Summary {
    id: String,
    title: String,
    category: Category,
    parent_id: Option<String>,
    completed: bool,
    has_content: bool,
    updated_at: String,
}

fn read_summary(row: &Row<'_>) -> rusqlite::Result<Summary> {
    Ok(Summary {
        id: row.get(0)?,
        title: row.get(1)?,
        category: read_category(&row.get::<_, String>(2)?)?,
        parent_id: row.get(3)?,
        completed: row.get(4)?,
        has_content: row.get(5)?,
        updated_at: row.get(6)?,
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Attachment {
    id: u32,
    mime_type: String,
    byte_length: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    data_base64: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Detail {
    #[serde(flatten)]
    summary: Summary,
    content_markdown: String,
    note_markdown: String,
    images: Vec<Attachment>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Page {
    items: Vec<Summary>,
    next_cursor: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct List {
    query: Option<String>,
    category: Option<Category>,
    limit: Option<u32>,
    cursor: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Get {
    pub id: String,
    #[serde(default)]
    pub include_images: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Create {
    title: String,
    #[serde(default)]
    content_markdown: String,
    #[serde(default)]
    note_markdown: String,
    category: Option<Category>,
    parent_id: Option<String>,
    #[serde(default)]
    images: Vec<content::Image>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Update {
    id: String,
    if_updated_at: Option<String>,
    title: Option<String>,
    content_markdown: Option<String>,
    note_markdown: Option<String>,
    images: Option<Vec<content::Image>>,
    completed: Option<bool>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Delete {
    pub id: String,
    if_updated_at: Option<String>,
}

pub(crate) fn list(connection: &Connection, input: List) -> Result<Page, &'static str> {
    let limit = input.limit.unwrap_or(20) as usize;
    let query = input.query.as_deref().map(str::trim);
    if !(1..=100).contains(&limit) || query.is_some_and(|query| query.chars().count() > 256) {
        return Err("invalid_arguments");
    }
    let mut statement = database(connection.prepare(&format!(
        "SELECT {SUMMARY_COLUMNS} FROM tasks
         WHERE deleted_at IS NULL
           AND (?1 IS NULL OR category = ?1)
           AND (?2 IS NULL OR id > ?2)
           AND (?3 IS NULL OR instr(lower(title), lower(?3)) > 0
                OR instr(lower(content_md), lower(?3)) > 0
                OR instr(lower(note_md), lower(?3)) > 0)
         ORDER BY id ASC LIMIT ?4"
    )))?;
    let rows = database(statement.query_map(
        params![
            input.category.map(Category::as_str),
            input.cursor,
            query,
            limit as i64 + 1
        ],
        read_summary,
    ))?;
    let mut items = database(rows.collect::<rusqlite::Result<Vec<_>>>())?;
    let next_cursor = if items.len() > limit {
        items.pop();
        items.last().map(|item| item.id.clone())
    } else {
        None
    };
    Ok(Page { items, next_cursor })
}

fn detail(connection: &Connection, id: &str, include_images: bool) -> Result<Detail, &'static str> {
    let (summary, content_markdown, note_markdown) = database(
        connection
            .query_row(
                &format!(
                    "SELECT {SUMMARY_COLUMNS}, content_md, note_md
                          FROM tasks WHERE id = ?1 AND deleted_at IS NULL"
                ),
                [id],
                |row| Ok((read_summary(row)?, row.get(7)?, row.get(8)?)),
            )
            .optional(),
    )?
    .ok_or("task_not_found")?;
    let mut statement = database(connection.prepare(
        "SELECT image_id, mime_type, length(image_data), CASE WHEN ?2 THEN image_data END
         FROM task_images WHERE task_id = ?1 ORDER BY image_id",
    ))?;
    let rows = database(statement.query_map(params![id, include_images], |row| {
        let data: Option<Vec<u8>> = row.get(3)?;
        Ok(Attachment {
            id: row.get(0)?,
            mime_type: row.get(1)?,
            byte_length: row.get(2)?,
            data_base64: data.map(|bytes| STANDARD.encode(bytes)),
        })
    }))?;
    Ok(Detail {
        summary,
        content_markdown,
        note_markdown,
        images: database(rows.collect())?,
    })
}

pub(crate) fn get(connection: &mut Connection, input: Get) -> Result<Detail, &'static str> {
    let transaction = database(connection.transaction())?;
    let result = detail(&transaction, &input.id, input.include_images)?;
    database(transaction.commit())?;
    Ok(result)
}

pub(crate) fn create(connection: &mut Connection, input: Create) -> Result<Detail, &'static str> {
    let transaction =
        database(connection.transaction_with_behavior(TransactionBehavior::Immediate))?;
    let task = insert_task(
        &transaction,
        TaskInput {
            title: input.title,
            content_markdown: input.content_markdown,
            images: input.images,
        },
        input.parent_id,
        input.category.unwrap_or(Category::Other),
        &input.note_markdown,
    )?;
    let result = detail(&transaction, &task.id, false)?;
    database(transaction.commit())?;
    Ok(result)
}

fn check_version(
    connection: &Connection,
    id: &str,
    expected: Option<&str>,
) -> Result<(), &'static str> {
    let actual: String = database(
        connection
            .query_row(
                "SELECT updated_at FROM tasks WHERE id = ?1 AND deleted_at IS NULL",
                [id],
                |row| row.get(0),
            )
            .optional(),
    )?
    .ok_or("task_not_found")?;
    if expected.is_some_and(|expected| expected != actual) {
        return Err("edit_conflict");
    }
    Ok(())
}

fn set_completion(connection: &Connection, id: &str, completed: bool) -> Result<(), &'static str> {
    let category = database(
        connection
            .query_row(
                "SELECT category FROM tasks WHERE id = ?1 AND deleted_at IS NULL",
                [id],
                |row| read_category(&row.get::<_, String>(0)?),
            )
            .optional(),
    )?
    .ok_or("task_not_found")?;
    match category {
        Category::Other => set_completed(connection, id, completed),
        Category::Daily => {
            let day = schedule::local_day(connection)?;
            if completed {
                schedule::set_daily_status(connection, id, &day, "completed")
            } else {
                database(connection.execute(
                    "DELETE FROM daily_task_log
                     WHERE task_id = ?1 AND day = ?2 AND status = 'completed'",
                    params![id, day],
                ))?;
                Ok(())
            }
        }
    }
}

pub(crate) fn update(connection: &mut Connection, input: Update) -> Result<Detail, &'static str> {
    let title = input.title.as_deref().map(task_title).transpose()?;
    let body = input
        .content_markdown
        .as_deref()
        .map(|body| markdown(body, "invalid_task"))
        .transpose()?;
    let note = input
        .note_markdown
        .as_deref()
        .map(|note| markdown(note, "invalid_note"))
        .transpose()?;
    if title.is_none()
        && body.is_none()
        && note.is_none()
        && input.images.is_none()
        && input.completed.is_none()
    {
        return Err("invalid_arguments");
    }
    let transaction =
        database(connection.transaction_with_behavior(TransactionBehavior::Immediate))?;
    check_version(&transaction, &input.id, input.if_updated_at.as_deref())?;
    if title.is_some() || body.is_some() || note.is_some() {
        database(transaction.execute(
            "UPDATE tasks SET title = COALESCE(?2, title), content_md = COALESCE(?3, content_md),
                              note_md = COALESCE(?4, note_md), updated_at = ?5 WHERE id = ?1",
            params![input.id, title, body, note, timestamp()?],
        ))?;
    }
    if let Some(completed) = input.completed {
        set_completion(&transaction, &input.id, completed)?;
    }
    if let Some(images) = input.images {
        database(transaction.execute("DELETE FROM task_images WHERE task_id = ?1", [&input.id]))?;
        content::save_images(&transaction, &input.id, images)?;
    }
    let result = detail(&transaction, &input.id, false)?;
    database(transaction.commit())?;
    Ok(result)
}

pub(crate) fn delete(connection: &mut Connection, input: &Delete) -> Result<(), &'static str> {
    let transaction =
        database(connection.transaction_with_behavior(TransactionBehavior::Immediate))?;
    check_version(&transaction, &input.id, input.if_updated_at.as_deref())?;
    schedule::retire(&transaction, &input.id)?;
    database(transaction.commit())
}
