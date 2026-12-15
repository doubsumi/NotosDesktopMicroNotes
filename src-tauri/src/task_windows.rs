use std::path::PathBuf;

use tauri::{AppHandle, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder};
use uuid::Uuid;

#[tauri::command]
pub(crate) async fn open_task_window(
    app: AppHandle,
    task_id: Option<String>,
    category: Option<String>,
) -> Result<(), &'static str> {
    let has_task = task_id.is_some();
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
            format!(
                "index.html?compose&category={}",
                if category.as_deref() == Some("daily") {
                    "daily"
                } else {
                    "other"
                }
            ),
            "录入任务",
        )
    };

    if let Some(window) = app.get_webview_window(&label) {
        window.show().map_err(|_| "window_error")?;
        window.unminimize().map_err(|_| "window_error")?;
        return window.set_focus().map_err(|_| "window_error");
    }

    let parent = app.get_webview_window("main");
    let parent_monitor = parent
        .as_ref()
        .and_then(|window| window.current_monitor().ok().flatten());
    let height = if has_task { 540.0 } else { 440.0 };
    let builder = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App(PathBuf::from(route)))
        .title(title)
        .inner_size(560.0, height)
        .min_inner_size(360.0, 270.0)
        .center()
        .always_on_top(true)
        .decorations(false)
        .disable_drag_drop_handler();
    #[cfg(windows)]
    let builder = {
        let builder = builder.skip_taskbar(true);
        match &parent {
            Some(parent) => builder.owner(parent).map_err(|_| "window_error")?,
            None => builder,
        }
    };
    let child = builder.build().map_err(|_| "window_error")?;

    if let Some(monitor) = parent_monitor
        && let Ok(size) = child.outer_size()
    {
        let area = monitor.work_area();
        let x = area.position.x + (area.size.width.saturating_sub(size.width) / 2) as i32;
        let y = area.position.y + (area.size.height.saturating_sub(size.height) / 2) as i32;
        child
            .set_position(PhysicalPosition::new(x, y))
            .map_err(|_| "window_error")?;
    }
    Ok(())
}
