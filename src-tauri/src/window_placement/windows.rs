use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, WPARAM},
    UI::{
        Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass},
        WindowsAndMessaging::{WM_ENDSESSION, WM_EXITSIZEMOVE, WM_NCDESTROY, WM_QUERYENDSESSION},
    },
};

use super::{Arc, Mutex, Store, WebviewWindow};

struct SnapshotWriter {
    window: WebviewWindow,
    store: Arc<Mutex<Store>>,
}

pub(super) fn register(window: &WebviewWindow, store: Arc<Mutex<Store>>) -> tauri::Result<()> {
    let hwnd = window.hwnd()?.0;
    let writer = Box::into_raw(Box::new(SnapshotWriter {
        window: window.clone(),
        store,
    }));
    // The window owns the writer until WM_NCDESTROY. Setup runs on its owner thread.
    if unsafe { SetWindowSubclass(hwnd, Some(window_proc), 1, writer as usize) } == 0 {
        unsafe { drop(Box::from_raw(writer)) };
        return Err(std::io::Error::other("SetWindowSubclass failed").into());
    }
    Ok(())
}

unsafe extern "system" fn window_proc(
    hwnd: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    subclass: usize,
    data: usize,
) -> LRESULT {
    let writer = data as *mut SnapshotWriter;
    if message == WM_NCDESTROY {
        unsafe {
            RemoveWindowSubclass(hwnd, Some(window_proc), subclass);
            drop(Box::from_raw(writer));
        }
    } else if matches!(message, WM_QUERYENDSESSION | WM_EXITSIZEMOVE)
        || (message == WM_ENDSESSION && wparam != 0)
    {
        // The callback is installed only while this allocation is live.
        let writer = unsafe { &*writer };
        if let Ok(mut store) = writer.store.try_lock() {
            store.record(&writer.window, true);
        }
    }
    unsafe { DefSubclassProc(hwnd, message, wparam, lparam) }
}
