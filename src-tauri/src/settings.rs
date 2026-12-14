use base64::{Engine, engine::general_purpose::STANDARD};
use rusqlite::{Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Emitter, Manager, State,
    async_runtime::spawn_blocking,
    ipc::{InvokeBody, Request, Response},
};
use tauri_plugin_autostart::ManagerExt;

use crate::tasks::{TaskStore, database};

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Theme {
    #[default]
    Day,
    Night,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Language {
    #[default]
    Zh,
    En,
}

fn update_app_title(app: &AppHandle, language: Language) {
    if let Some(window) = app.get_webview_window("main") {
        let title = match language {
            Language::Zh => "南风备忘录",
            Language::En => "NotosDesktopMicroNotes",
        };
        let _ = window.set_title(title);
    }
}

const MAX_BACKGROUND_BYTES: usize = 15 * 1024 * 1024;
const BACKGROUND_KEY: &str = "background_data_url";
const OPACITY_KEY: &str = "background_opacity";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BackgroundSettings {
    mime: Option<String>,
    opacity: f32,
}

fn image_parts(value: &str) -> Option<(&str, &str)> {
    value.strip_prefix("data:")?.split_once(";base64,")
}

fn read_background(connection: &Connection) -> Result<BackgroundSettings, &'static str> {
    let stored = preference(connection, BACKGROUND_KEY)?;
    let mime = stored
        .as_deref()
        .and_then(image_parts)
        .map(|(mime, _)| mime.to_owned());
    let opacity = preference(connection, OPACITY_KEY)?
        .and_then(|value| value.parse::<f32>().ok())
        .filter(|value| value.is_finite())
        .unwrap_or(1.0)
        .clamp(0.0, 1.0);
    Ok(BackgroundSettings { mime, opacity })
}

fn save_background_image(
    connection: &Connection,
    bytes: &[u8],
) -> Result<&'static str, &'static str> {
    if bytes.len() > MAX_BACKGROUND_BYTES {
        return Err("invalid_background");
    }
    let mime = ["image/png", "image/jpeg", "image/gif", "image/webp"]
        .into_iter()
        .find(|mime| crate::tasks::content::matches_image_type(mime, bytes))
        .ok_or("invalid_background")?;
    save_preference(
        connection,
        BACKGROUND_KEY,
        &format!("data:{mime};base64,{}", STANDARD.encode(bytes)),
    )?;
    Ok(mime)
}

fn read_background_image(connection: &Connection) -> Result<Vec<u8>, &'static str> {
    let stored = preference(connection, BACKGROUND_KEY)?;
    let Some((_, payload)) = stored.as_deref().and_then(image_parts) else {
        return Ok(Vec::new());
    };
    STANDARD.decode(payload).map_err(|_| "invalid_background")
}

fn preference(connection: &Connection, key: &str) -> Result<Option<String>, &'static str> {
    database(
        connection
            .query_row(
                "SELECT value FROM preferences WHERE key = ?1",
                [key],
                |row| row.get(0),
            )
            .optional(),
    )
}

fn save_preference(connection: &Connection, key: &str, value: &str) -> Result<(), &'static str> {
    database(connection.execute(
        "INSERT INTO preferences (key, value) VALUES (?1, ?2)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        rusqlite::params![key, value],
    ))?;
    Ok(())
}

fn read_theme(connection: &Connection) -> Result<Theme, &'static str> {
    let stored = database(
        connection
            .query_row(
                "SELECT value FROM preferences WHERE key = 'theme'",
                [],
                |row| row.get::<_, String>(0),
            )
            .optional(),
    )?;
    Ok(if stored.as_deref() == Some("night") {
        Theme::Night
    } else {
        Theme::Day
    })
}

fn save_theme(connection: &Connection, theme: Theme) -> Result<(), &'static str> {
    let value = match theme {
        Theme::Day => "day",
        Theme::Night => "night",
    };
    database(connection.execute(
        "INSERT INTO preferences (key, value) VALUES ('theme', ?1)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        [value],
    ))?;
    Ok(())
}

#[tauri::command]
pub(crate) async fn get_theme(store: State<'_, TaskStore>) -> Result<Theme, &'static str> {
    store.run(|connection| read_theme(connection)).await
}

#[tauri::command]
pub(crate) async fn set_theme(
    app: AppHandle,
    store: State<'_, TaskStore>,
    theme: Theme,
) -> Result<(), &'static str> {
    store
        .run(move |connection| save_theme(connection, theme))
        .await?;
    let _ = app.emit("theme-changed", theme);
    Ok(())
}

#[tauri::command]
pub(crate) async fn get_language(
    app: AppHandle,
    store: State<'_, TaskStore>,
) -> Result<Language, &'static str> {
    store
        .run(|connection| {
            Ok(match preference(connection, "language")?.as_deref() {
                Some("en") => Language::En,
                _ => Language::Zh,
            })
        })
        .await
        .inspect(|language| update_app_title(&app, *language))
}

#[tauri::command]
pub(crate) async fn set_language(
    app: AppHandle,
    store: State<'_, TaskStore>,
    language: Language,
) -> Result<(), &'static str> {
    let value = if language == Language::En { "en" } else { "zh" };
    store
        .run(move |connection| save_preference(connection, "language", value))
        .await?;
    update_app_title(&app, language);
    let _ = app.emit("language-changed", language);
    Ok(())
}

#[tauri::command]
pub(crate) async fn get_background(
    store: State<'_, TaskStore>,
) -> Result<BackgroundSettings, &'static str> {
    store.run(|connection| read_background(connection)).await
}

#[tauri::command]
pub(crate) async fn get_background_image(
    store: State<'_, TaskStore>,
) -> Result<Response, &'static str> {
    store
        .run(|connection| read_background_image(connection))
        .await
        .map(Response::new)
}

#[tauri::command]
pub(crate) async fn set_background_image(
    request: Request<'_>,
    store: State<'_, TaskStore>,
) -> Result<&'static str, &'static str> {
    let bytes = match request.body() {
        InvokeBody::Raw(bytes) if bytes.len() <= MAX_BACKGROUND_BYTES => bytes.clone(),
        // Tauri's postMessage fallback serializes binary payloads as JSON arrays.
        InvokeBody::Json(value) => Vec::<u8>::deserialize(value)
            .ok()
            .filter(|bytes| bytes.len() <= MAX_BACKGROUND_BYTES)
            .ok_or("invalid_background")?,
        _ => return Err("invalid_background"),
    };
    store
        .run(move |connection| save_background_image(connection, &bytes))
        .await
}

#[tauri::command]
pub(crate) async fn set_background_opacity(
    store: State<'_, TaskStore>,
    opacity: f32,
) -> Result<(), &'static str> {
    if !opacity.is_finite() {
        return Err("invalid_background");
    }
    let opacity = opacity.clamp(0.0, 1.0);
    store
        .run(move |connection| save_preference(connection, OPACITY_KEY, &opacity.to_string()))
        .await
}

#[tauri::command]
pub(crate) async fn remove_background(store: State<'_, TaskStore>) -> Result<(), &'static str> {
    store
        .run(|connection| {
            database(connection.execute(
                "DELETE FROM preferences WHERE key IN (?1, ?2)",
                [BACKGROUND_KEY, OPACITY_KEY],
            ))?;
            Ok(())
        })
        .await
}

#[tauri::command]
pub(crate) async fn get_autostart(app: AppHandle) -> Result<bool, &'static str> {
    spawn_blocking(move || app.autolaunch().is_enabled().map_err(|_| "autostart_error"))
        .await
        .map_err(|_| "autostart_error")?
}

#[tauri::command]
pub(crate) async fn set_autostart(app: AppHandle, enabled: bool) -> Result<bool, &'static str> {
    spawn_blocking(move || {
        let manager = app.autolaunch();
        if enabled {
            manager.enable()
        } else {
            manager.disable()
        }
        .map_err(|_| "autostart_error")?;
        manager.is_enabled().map_err(|_| "autostart_error")
    })
    .await
    .map_err(|_| "autostart_error")?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn background_image_round_trips_and_invalid_replacement_keeps_it() {
        let mut connection = Connection::open_in_memory().unwrap();
        crate::tasks::migrate(&mut connection).unwrap();
        let gif = STANDARD
            .decode("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7")
            .unwrap();
        assert_eq!(
            read_background_image(&connection).unwrap(),
            Vec::<u8>::new()
        );
        save_preference(&connection, OPACITY_KEY, "0.4").unwrap();
        assert_eq!(save_background_image(&connection, &gif), Ok("image/gif"));
        assert_eq!(
            save_background_image(&connection, b"not an image"),
            Err("invalid_background")
        );
        let settings = read_background(&connection).unwrap();
        assert_eq!(settings.mime.as_deref(), Some("image/gif"));
        assert_eq!(settings.opacity, 0.4);
        assert_eq!(read_background_image(&connection).unwrap(), gif);
    }

    #[test]
    fn theme_defaults_to_day_and_round_trips_in_sqlite() {
        let mut connection = Connection::open_in_memory().unwrap();
        crate::tasks::migrate(&mut connection).unwrap();
        assert_eq!(read_theme(&connection), Ok(Theme::Day));
        save_theme(&connection, Theme::Night).unwrap();
        assert_eq!(read_theme(&connection), Ok(Theme::Night));
        save_theme(&connection, Theme::Day).unwrap();
        assert_eq!(read_theme(&connection), Ok(Theme::Day));
    }
}
