pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("NotosDesktopMicroNotes failed to start");
}
