use std::{
    cell::Cell,
    path::Path,
    rc::Rc,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use tauri::{AppHandle, Manager, WebviewWindow};
use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, POINT, WPARAM},
    UI::{
        Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass},
        WindowsAndMessaging::{
            GA_ROOT, GetAncestor, GetCursorPos, IsIconic, IsWindowVisible, KillTimer,
            RegisterWindowMessageW, SetTimer, WM_NCDESTROY, WM_TIMER, WindowFromPoint,
        },
    },
};

const TIMER: usize = 0x4e54;
const HOVER_GRACE: Duration = Duration::from_secs(1);
const CHANGE_GRACE: Duration = Duration::from_secs(5);

#[derive(Default)]
struct Visibility {
    hover_until: Option<Instant>,
    change_until: Option<Instant>,
}

impl Visibility {
    fn show(&mut self, now: Instant, hovered: bool, minimized: bool) -> bool {
        if hovered {
            self.hover_until = Some(now + HOVER_GRACE);
        }
        minimized
            || self.hover_until.is_some_and(|until| now < until)
            || self.change_until.is_some_and(|until| now < until)
    }
}

#[derive(Clone, Default)]
struct Activity(Arc<Mutex<Visibility>>);

struct Taskbar {
    window: WebviewWindow,
    activity: Activity,
    displayed: Cell<Option<bool>>,
    explorer_message: u32,
    changed_message: Option<u32>,
}

impl Taskbar {
    fn update(&self, hwnd: HWND) {
        if unsafe { IsWindowVisible(hwnd) } == 0 {
            return;
        }
        let hovered = pointer_on_window(self.window.app_handle());
        let minimized = unsafe { IsIconic(hwnd) } != 0;
        let show = self
            .activity
            .0
            .lock()
            .ok()
            .map(|mut activity| activity.show(Instant::now(), hovered, minimized))
            .unwrap_or(true);
        if self.displayed.get() != Some(show) {
            self.displayed.set(Some(show));
            if self.window.set_skip_taskbar(!show).is_err() {
                self.displayed.set(None);
            }
        }
    }
}

fn pointer_on_window(app: &AppHandle) -> bool {
    let mut point = POINT::default();
    if unsafe { GetCursorPos(&mut point) } == 0 {
        return false;
    }
    // WebView2 can own the child HWND under the pointer. Compare top-level handles.
    let hit = unsafe { GetAncestor(WindowFromPoint(point), GA_ROOT) };
    !hit.is_null()
        && app
            .webview_windows()
            .values()
            .any(|window| window.hwnd().is_ok_and(|hwnd| hwnd.0 == hit))
}

pub(crate) fn database_changed(app: &AppHandle) {
    if let Some(activity) = app.try_state::<Activity>()
        && let Ok(mut activity) = activity.inner().0.lock()
    {
        activity.change_until = Some(Instant::now() + CHANGE_GRACE);
    }
}

pub(crate) fn register(window: &WebviewWindow, directory: &Path) -> tauri::Result<()> {
    let hwnd = window.hwnd()?.0;
    let activity = Activity::default();
    let app = window.app_handle();
    let explorer_name: Vec<u16> = "TaskbarCreated".encode_utf16().chain([0]).collect();
    let taskbar = Rc::into_raw(Rc::new(Taskbar {
        window: window.clone(),
        activity: activity.clone(),
        displayed: Cell::new(None),
        explorer_message: unsafe { RegisterWindowMessageW(explorer_name.as_ptr()) },
        changed_message: crate::task_changes::windows_message(directory),
    }));
    // The window owns this state until WM_NCDESTROY.
    if unsafe { SetWindowSubclass(hwnd, Some(window_proc), 1, taskbar as usize) } == 0 {
        unsafe { drop(Rc::from_raw(taskbar)) };
        return Err(std::io::Error::other("Taskbar subclass registration failed").into());
    }
    if unsafe { SetTimer(hwnd, TIMER, 100, None) } == 0 {
        unsafe {
            RemoveWindowSubclass(hwnd, Some(window_proc), 1);
            drop(Rc::from_raw(taskbar));
        }
        return Err(std::io::Error::other("Taskbar timer registration failed").into());
    }
    app.manage(activity);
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
    let taskbar = data as *const Taskbar;
    if message == WM_NCDESTROY {
        unsafe {
            KillTimer(hwnd, TIMER);
            RemoveWindowSubclass(hwnd, Some(window_proc), subclass);
            drop(Rc::from_raw(taskbar));
        }
    } else if message != 0 {
        // The shell may send messages synchronously while the taskbar entry changes.
        let taskbar = unsafe {
            Rc::increment_strong_count(taskbar);
            Rc::from_raw(taskbar)
        };
        if taskbar.changed_message == Some(message) {
            crate::task_changes::changed(taskbar.window.app_handle());
        } else if message == taskbar.explorer_message {
            taskbar.displayed.set(None);
        } else if message == WM_TIMER && wparam == TIMER {
            taskbar.update(hwnd);
        }
    }
    unsafe { DefSubclassProc(hwnd, message, wparam, lparam) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn combines_hover_and_write_deadlines_and_keeps_minimized_windows_recoverable() {
        let start = Instant::now();
        let mut visibility = Visibility::default();
        assert!(!visibility.show(start, false, false));
        assert!(visibility.show(start, true, false));
        assert!(visibility.show(start + Duration::from_millis(999), false, false));
        assert!(!visibility.show(start + HOVER_GRACE, false, false));
        visibility.change_until = Some(start + CHANGE_GRACE);
        assert!(visibility.show(start + HOVER_GRACE, false, false));
        assert!(!visibility.show(start + CHANGE_GRACE, false, false));
        assert!(visibility.show(start + CHANGE_GRACE, false, true));
        assert!(!visibility.show(start + CHANGE_GRACE, false, false));
    }
}
