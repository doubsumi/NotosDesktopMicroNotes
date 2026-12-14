use base64::{Engine, engine::general_purpose::STANDARD};
use rusqlite::{Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State, async_runtime::spawn_blocking};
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

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BackgroundSettings {
    pub data_url: Option<String>,
    pub opacity: f32,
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
    store
        .run(|connection| {
            let data_url =
                preference(connection, "background_data_url")?.filter(|value| !value.is_empty());
            let opacity = preference(connection, "background_opacity")?
                .and_then(|value| value.parse::<f32>().ok())
                .unwrap_or(1.0)
                .clamp(0.0, 1.0);
            Ok(BackgroundSettings { data_url, opacity })
        })
        .await
}

#[tauri::command]
pub(crate) async fn set_background(
    app: AppHandle,
    store: State<'_, TaskStore>,
    data_url: Option<String>,
    opacity: f32,
) -> Result<BackgroundSettings, &'static str> {
    if !opacity.is_finite() {
        return Err("invalid_background");
    }
    let opacity = opacity.clamp(0.0, 1.0);
    store
        .run(move |connection| {
            if let Some(value) = &data_url {
                let limit = 15 * 1024 * 1024;
                let (mime, payload) = value
                    .strip_prefix("data:")
                    .and_then(|value| value.split_once(";base64,"))
                    .ok_or("invalid_background")?;
                if payload.len() > limit / 3 * 4 {
                    return Err("invalid_background");
                }
                let bytes = STANDARD.decode(payload).map_err(|_| "invalid_background")?;
                if !crate::tasks::content::matches_image_type(mime, &bytes) {
                    return Err("invalid_background");
                }
            }
            let transaction = database(connection.transaction())?;
            save_preference(
                &transaction,
                "background_data_url",
                data_url.as_deref().unwrap_or(""),
            )?;
            save_preference(&transaction, "background_opacity", &opacity.to_string())?;
            database(transaction.commit())?;
            Ok(BackgroundSettings { data_url, opacity })
        })
        .await
        .inspect(|value| {
            let _ = app.emit_to("main", "background-changed", value);
        })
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
