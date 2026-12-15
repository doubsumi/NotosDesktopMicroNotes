use base64::{Engine, engine::general_purpose::STANDARD};
use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};
use serde::{Deserialize, Serialize};
use tauri::{State, Url};

use super::{TaskStore, database, markdown, task_title, timestamp};

const MAX_IMAGES: usize = 8;
const MAX_IMAGE_BYTES: usize = 5 * 1024 * 1024;
const MAX_TOTAL_BYTES: usize = 15 * 1024 * 1024;

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Image {
    id: u32,
    mime_type: String,
    data_base64: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TaskContent {
    title: String,
    content_markdown: String,
    images: Vec<Image>,
}

pub(crate) fn update_content(
    connection: &mut Connection,
    id: &str,
    title: String,
    content_markdown: String,
) -> Result<TaskContent, &'static str> {
    let title = task_title(&title)?;
    let content_markdown = markdown(&content_markdown, "invalid_task")?;
    let transaction =
        database(connection.transaction_with_behavior(TransactionBehavior::Immediate))?;
    let changed = database(transaction.execute(
        "UPDATE tasks SET title = ?2, content_md = ?3, updated_at = ?4
         WHERE id = ?1 AND deleted_at IS NULL",
        params![id, title, content_markdown, timestamp()?],
    ))?;
    if changed == 0 {
        return Err("task_not_found");
    }
    let result = get_content(&transaction, id)?;
    database(transaction.commit())?;
    Ok(result)
}

pub(crate) fn matches_image_type(mime: &str, bytes: &[u8]) -> bool {
    match mime {
        "image/png" => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
        "image/jpeg" => bytes.starts_with(b"\xff\xd8\xff"),
        "image/gif" => bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a"),
        "image/webp" => bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP"),
        _ => false,
    }
}

pub(super) fn save_images(
    connection: &Connection,
    task_id: &str,
    images: Vec<Image>,
) -> Result<(), &'static str> {
    if images.len() > MAX_IMAGES {
        return Err("invalid_images");
    }
    let mut total = 0;
    let mut ids = std::collections::HashSet::new();
    let mut insert = database(connection.prepare(
        "INSERT INTO task_images (task_id, image_id, mime_type, image_data) VALUES (?1, ?2, ?3, ?4)"
    ))?;
    for image in images {
        if image.id == 0
            || !ids.insert(image.id)
            || image.data_base64.len() > MAX_IMAGE_BYTES.div_ceil(3) * 4
        {
            return Err("invalid_images");
        }
        let bytes = STANDARD
            .decode(image.data_base64)
            .map_err(|_| "invalid_images")?;
        total += bytes.len();
        if bytes.len() > MAX_IMAGE_BYTES
            || total > MAX_TOTAL_BYTES
            || !matches_image_type(&image.mime_type, &bytes)
        {
            return Err("invalid_images");
        }
        database(insert.execute(params![task_id, image.id, image.mime_type, bytes]))?;
    }
    Ok(())
}

fn get_content(connection: &Connection, id: &str) -> Result<TaskContent, &'static str> {
    let (title, content_markdown) = database(
        connection
            .query_row(
                "SELECT title, content_md FROM tasks WHERE id = ?1",
                [id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional(),
    )?
    .ok_or("task_not_found")?;
    let mut statement = database(connection.prepare(
        "SELECT image_id, mime_type, image_data FROM task_images WHERE task_id = ?1 ORDER BY image_id"
    ))?;
    let rows = database(statement.query_map([id], |row| {
        let bytes: Vec<u8> = row.get(2)?;
        Ok(Image {
            id: row.get(0)?,
            mime_type: row.get(1)?,
            data_base64: STANDARD.encode(bytes),
        })
    }))?;
    Ok(TaskContent {
        title,
        content_markdown,
        images: database(rows.collect())?,
    })
}

#[tauri::command]
pub(crate) async fn get_task_content(
    store: State<'_, TaskStore>,
    id: String,
) -> Result<TaskContent, &'static str> {
    store
        .run(move |connection| get_content(connection, &id))
        .await
}

#[tauri::command]
pub(crate) async fn update_task_content(
    app: tauri::AppHandle,
    store: State<'_, TaskStore>,
    id: String,
    title: String,
    content_markdown: String,
) -> Result<TaskContent, &'static str> {
    let result = store
        .run(move |connection| update_content(connection, &id, title, content_markdown))
        .await?;
    crate::task_changes::changed(&app);
    Ok(result)
}

#[tauri::command]
pub(crate) fn open_web_link(url: String) -> Result<(), &'static str> {
    let url = Url::parse(&url).map_err(|_| "invalid_link")?;
    if !matches!(url.scheme(), "http" | "https") || url.host().is_none() {
        return Err("invalid_link");
    }
    open::that_detached(url.as_str()).map_err(|_| "open_link_failed")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tasks::{Category, TaskInput, create, migrate, schedule::list};

    #[test]
    fn saves_multiline_markdown_and_image_as_one_task() {
        let mut connection = Connection::open_in_memory().unwrap();
        migrate(&mut connection).unwrap();
        let body = "- first\n- second\n\n![image](attachment:1)";
        let image = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL9sAAAAASUVORK5CYII=";
        let entry = create(
            &mut connection,
            TaskInput {
                title: "One task".into(),
                content_markdown: body.into(),
                images: vec![Image {
                    id: 1,
                    mime_type: "image/png".into(),
                    data_base64: image.into(),
                }],
            },
            None,
            Category::Other,
        )
        .unwrap();
        assert_eq!(list(&connection).unwrap().len(), 1);
        let details = get_content(&connection, &entry.id).unwrap();
        assert_eq!(details.content_markdown, body);
        assert_eq!(details.images[0].data_base64, image);
        let title_only = create(
            &mut connection,
            TaskInput::titled("Title".into()),
            None,
            Category::Other,
        )
        .unwrap();
        assert!(!title_only.has_content);
    }

    #[test]
    fn rolls_back_creation_if_an_attachment_is_invalid() {
        let mut connection = Connection::open_in_memory().unwrap();
        migrate(&mut connection).unwrap();
        let result = create(
            &mut connection,
            TaskInput {
                title: "Invalid image".into(),
                content_markdown: "![image](attachment:1)".into(),
                images: vec![Image {
                    id: 1,
                    mime_type: "image/png".into(),
                    data_base64: STANDARD.encode(b"text"),
                }],
            },
            None,
            Category::Other,
        );
        assert_eq!(result, Err("invalid_images"));
        assert!(list(&connection).unwrap().is_empty());
    }
}
