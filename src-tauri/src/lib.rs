pub mod mcp;
mod platform;
mod settings;
mod task_changes;
mod task_windows;
#[cfg(windows)]
mod taskbar;
mod tasks;
mod window_placement;

use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .on_window_event(|window, event| {
            let main_closed = matches!(event, tauri::WindowEvent::Destroyed);
            if window.label() == "main"
                && (main_closed || matches!(event, tauri::WindowEvent::Focused(true)))
            {
                for (label, popup) in window.webview_windows() {
                    if label == "task-editor" && !main_closed {
                        let _ = popup.hide();
                    } else if label == "task-editor" || label.starts_with("task-reader-") {
                        let _ = popup.close();
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            tasks::schedule::list_tasks,
            tasks::create_task,
            tasks::create_subtask,
            tasks::update_task_note,
            tasks::content::get_task_content,
            tasks::content::update_task_content,
            tasks::content::open_web_link,
            tasks::schedule::act_on_task,
            tasks::schedule::move_task,
            task_windows::open_task_window,
            settings::get_autostart,
            settings::set_autostart,
            settings::get_theme,
            settings::set_theme,
            settings::get_language,
            settings::set_language,
            settings::get_background,
            settings::get_background_image,
            settings::set_background_image,
            settings::set_background_opacity,
            settings::remove_background
        ])
        .setup(|app| {
            let directory = app.path().app_data_dir()?;
            if let Err(error) = std::fs::create_dir_all(&directory) {
                eprintln!("Could not prepare app data directory: {error}");
            }
            let store = tasks::TaskStore(directory.clone());
            let window = app
                .get_webview_window("main")
                .expect("main window must be configured");
            if let Err(error) = window_placement::register(&window, &directory) {
                eprintln!("Could not restore main window placement: {error}");
            }
            #[cfg(windows)]
            let taskbar_registered = taskbar::register(&window, &directory)
                .inspect_err(|error| eprintln!("Could not manage taskbar visibility: {error}"))
                .is_ok();
            #[cfg(target_os = "linux")]
            task_changes::watch(app.handle().clone(), &directory);
            app.manage(store);
            window.show()?;
            #[cfg(windows)]
            if taskbar_registered {
                let _ = window.set_skip_taskbar(true);
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("NotosDesktopMicroNotes failed to start");
}
