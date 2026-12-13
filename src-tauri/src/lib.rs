mod platform;
mod tasks;

use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            tasks::schedule::list_tasks,
            tasks::create_tasks,
            tasks::create_subtask,
            tasks::update_task_note,
            tasks::schedule::act_on_task,
            tasks::schedule::move_task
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
