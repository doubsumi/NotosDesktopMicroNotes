fn main() {
    // Tauri's resource compiler must rerun when the Windows icon changes.
    println!("cargo:rerun-if-changed=icons/icon.ico");
    tauri_build::build();
}
