mod platform;
mod settings;
mod task_windows;
mod tasks;

use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            tasks::schedule::list_tasks,
            tasks::create_task,
            tasks::create_subtask,
            tasks::update_task_note,
            tasks::content::get_task_content,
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
            app.manage(tasks::TaskStore(app.path().app_data_dir()?));
            let window = app
                .get_webview_window("main")
                .expect("main window must be configured");
            if let Err(error) = platform::place_main_window(&window) {
                eprintln!("Could not position main window: {error}");
            }
            window.show()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("NotosDesktopMicroNotes failed to start");
}
