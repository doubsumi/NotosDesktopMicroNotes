mod platform;

use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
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
