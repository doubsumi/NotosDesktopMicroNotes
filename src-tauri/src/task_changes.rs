use std::path::Path;

use tauri::{AppHandle, Emitter};

pub(crate) fn changed(app: &AppHandle) {
    #[cfg(windows)]
    crate::taskbar::database_changed(app);
    let _ = app.emit_to("main", "tasks-changed", ());
}

#[cfg(any(windows, target_os = "linux"))]
fn database_key(directory: &Path) -> Option<u64> {
    let directory = directory.canonicalize().ok()?;
    #[cfg(windows)]
    let directory = directory.as_os_str().to_string_lossy().to_lowercase();
    #[cfg(windows)]
    let bytes = directory.as_bytes();
    #[cfg(target_os = "linux")]
    let bytes = directory.as_os_str().as_encoded_bytes();

    // FNV-1a keeps the identifier stable across separately built executables.
    Some(bytes.iter().fold(0xcbf29ce484222325, |hash, &byte| {
        (hash ^ u64::from(byte)).wrapping_mul(0x100000001b3)
    }))
}

#[cfg(windows)]
pub(crate) fn windows_message(directory: &Path) -> Option<u32> {
    use windows_sys::Win32::UI::WindowsAndMessaging::RegisterWindowMessageW;

    let key = database_key(directory)?;
    let name: Vec<u16> = format!("com.notos.desktopmicronotes.tasks-changed.{key:016x}")
        .encode_utf16()
        .chain([0])
        .collect();
    let message = unsafe { RegisterWindowMessageW(name.as_ptr()) };
    (message != 0).then_some(message)
}

#[cfg(windows)]
pub(crate) fn publish(directory: &Path) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{HWND_BROADCAST, PostMessageW};

    if let Some(message) = windows_message(directory) {
        unsafe { PostMessageW(HWND_BROADCAST, message, 0, 0) };
    }
}

#[cfg(target_os = "linux")]
fn linux_address(directory: &Path) -> Option<std::os::unix::net::SocketAddr> {
    use std::os::{linux::net::SocketAddrExt, unix::net::SocketAddr};

    let name = format!(
        "com.notos.desktopmicronotes.tasks-changed.{:016x}",
        database_key(directory)?
    );
    SocketAddr::from_abstract_name(name.as_bytes()).ok()
}

#[cfg(target_os = "linux")]
pub(crate) fn watch(app: AppHandle, directory: &Path) {
    use std::os::unix::net::UnixDatagram;

    if let Some(address) = linux_address(directory) {
        match UnixDatagram::bind_addr(&address) {
            Ok(socket) => {
                std::thread::spawn(move || {
                    while socket.recv(&mut [0]).is_ok() {
                        changed(&app);
                    }
                });
            }
            Err(error) => eprintln!("Could not subscribe to MCP task changes: {error}"),
        }
    }
}

#[cfg(target_os = "linux")]
pub(crate) fn publish(directory: &Path) {
    use std::os::unix::net::UnixDatagram;

    if let Some(address) = linux_address(directory)
        && let Ok(socket) = UnixDatagram::unbound()
    {
        // Delivery is optional while the desktop application is closed.
        let _ = socket.set_nonblocking(true);
        let _ = socket.send_to_addr(&[1], &address);
    }
}

#[cfg(not(any(windows, target_os = "linux")))]
pub(crate) fn publish(_: &Path) {}
