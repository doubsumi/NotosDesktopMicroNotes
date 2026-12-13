use rusqlite::{Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State, async_runtime::spawn_blocking};
use tauri_plugin_autostart::ManagerExt;

use crate::tasks::{TaskStore, database};

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Theme {
    #[default]
    Day,
    Night,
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
