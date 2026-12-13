use std::path::PathBuf;

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};
use uuid::Uuid;

#[tauri::command]
pub(crate) async fn open_task_window(
    app: AppHandle,
    task_id: Option<String>,
) -> Result<(), &'static str> {
    let (label, route, title) = if let Some(id) = task_id {
        let id = Uuid::parse_str(&id).map_err(|_| "invalid_task_id")?;
        (
            format!("task-reader-{id}"),
            format!("index.html?task={id}"),
            "任务内容",
        )
    } else {
        (
            "task-editor".to_owned(),
            "index.html?compose".to_owned(),
            "快速记录",
        )
    };

    if let Some(window) = app.get_webview_window(&label) {
        window.unminimize().map_err(|_| "window_error")?;
        return window.set_focus().map_err(|_| "window_error");
    }

    WebviewWindowBuilder::new(&app, &label, WebviewUrl::App(PathBuf::from(route)))
        .title(title)
        .inner_size(560.0, 440.0)
        .min_inner_size(360.0, 270.0)
        .center()
        .always_on_top(true)
        .decorations(false)
        .disable_drag_drop_handler()
        .build()
        .map(|_| ())
        .map_err(|_| "window_error")
}
