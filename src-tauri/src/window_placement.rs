use std::{
    fs::{self, File},
    io::{self, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use tauri::{LogicalSize, PhysicalPosition, PhysicalSize, WebviewWindow, WindowEvent};

#[cfg(windows)]
mod windows;

const SAVE_INTERVAL: Duration = Duration::from_millis(200);

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
struct Placement {
    position: Option<(i32, i32)>,
    width: f64,
    height: f64,
    maximized: bool,
}

impl Placement {
    fn restore(self, window: &WebviewWindow) -> tauri::Result<()> {
        if crate::platform::supports_window_position() {
            let monitor = self
                .position
                .and_then(|(x, y)| {
                    window
                        .monitor_from_point(f64::from(x), f64::from(y))
                        .ok()
                        .flatten()
                })
                .or(window.primary_monitor()?);

            if let Some(monitor) = monitor {
                let area = monitor.work_area();
                let scale = monitor.scale_factor();
                let requested = LogicalSize::new(self.width, self.height).to_physical::<u32>(scale);
                let size = PhysicalSize::new(
                    requested.width.min(area.size.width),
                    requested.height.min(area.size.height),
                );
                let (x, y) = self.position.unwrap_or((area.position.x, area.position.y));
                window.set_position(PhysicalPosition::new(
                    clamp_axis(x, area.position.x, area.size.width, size.width),
                    clamp_axis(y, area.position.y, area.size.height, size.height),
                ))?;
                window.set_size(size)?;
            } else {
                window.set_size(LogicalSize::new(self.width, self.height))?;
            }
        } else {
            window.set_size(LogicalSize::new(self.width, self.height))?;
        }
        if self.maximized {
            window.maximize()?;
        }
        Ok(())
    }
}

fn clamp_axis(value: i32, start: i32, available: u32, requested: u32) -> i32 {
    let end = i64::from(start) + i64::from(available.saturating_sub(requested));
    i64::from(value).clamp(i64::from(start), end.min(i64::from(i32::MAX))) as i32
}

struct Store {
    path: PathBuf,
    latest: Option<Placement>,
    saved: Option<Placement>,
    saved_at: Option<Instant>,
}

impl Store {
    fn record(&mut self, window: &WebviewWindow, flush: bool) {
        if let Some(current) = capture(window) {
            self.latest = Some(match self.latest {
                Some(previous) if current.maximized => Placement {
                    maximized: true,
                    ..previous
                },
                _ => current,
            });
        }
        let Some(placement) = self.latest else { return };
        if self.saved == Some(placement) {
            return;
        }
        if !flush && self.saved_at.is_some_and(|at| at.elapsed() < SAVE_INTERVAL) {
            return;
        }
        self.saved_at = Some(Instant::now());
        match write_placement(&self.path, placement) {
            Ok(()) => self.saved = Some(placement),
            Err(error) => eprintln!("Could not save main window placement: {error}"),
        }
    }
}

fn capture(window: &WebviewWindow) -> Option<Placement> {
    if window.is_minimized().unwrap_or(true) {
        return None;
    }
    let (Ok(maximized), Ok(size), Ok(scale)) = (
        window.is_maximized(),
        window.inner_size(),
        window.scale_factor(),
    ) else {
        return None;
    };
    if size.width == 0 || size.height == 0 {
        return None;
    }
    let size = size.to_logical::<f64>(scale);
    let position = if crate::platform::supports_window_position() {
        window.outer_position().ok().map(|point| (point.x, point.y))
    } else {
        None
    };
    Some(Placement {
        position,
        width: size.width,
        height: size.height,
        maximized,
    })
}

fn write_placement(path: &Path, placement: Placement) -> io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    // Each process stages its own file so concurrent instances cannot share a partial write.
    let staged = path.with_extension(format!("{}.tmp", std::process::id()));
    let mut file = File::create(&staged)?;
    file.write_all(&serde_json::to_vec(&placement)?)?;
    file.sync_all()?;
    drop(file);
    fs::rename(staged, path)
}

fn read_placement(path: &Path) -> Option<Placement> {
    let placement: Placement = serde_json::from_slice(&fs::read(path).ok()?).ok()?;
    (placement.width.is_finite()
        && placement.height.is_finite()
        && (1.0..=32768.0).contains(&placement.width)
        && (1.0..=32768.0).contains(&placement.height))
    .then_some(placement)
}

pub(crate) fn register(window: &WebviewWindow, directory: &Path) -> tauri::Result<()> {
    let path = directory.join("main-window.json");
    let saved = read_placement(&path);
    let result = if let Some(placement) = saved {
        placement.restore(window)
    } else {
        crate::platform::place_main_window(window)
    };
    let store = Arc::new(Mutex::new(Store {
        path,
        latest: saved,
        saved,
        saved_at: None,
    }));
    let observed_window = window.clone();
    let observed_store = Arc::clone(&store);
    window.on_window_event(move |event| {
        let flush = match event {
            WindowEvent::CloseRequested { .. } | WindowEvent::Focused(false) => true,
            WindowEvent::Moved(_)
            | WindowEvent::Resized(_)
            | WindowEvent::ScaleFactorChanged { .. } => false,
            _ => return,
        };
        if let Ok(mut store) = observed_store.try_lock() {
            store.record(&observed_window, flush);
        }
    });

    #[cfg(windows)]
    if let Err(error) = windows::register(window, store) {
        eprintln!("Could not register main window shutdown handler: {error}");
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clamps_saved_position_to_available_work_area() {
        assert_eq!(clamp_axis(-2400, -1920, 1920, 360), -1920);
        assert_eq!(clamp_axis(-100, -1920, 1920, 360), -360);
        assert_eq!(clamp_axis(800, 0, 700, 900), 0);
    }

    #[test]
    fn replaces_the_previous_snapshot() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let path = dir.join("main-window.json");
        let mut placement = Placement {
            position: Some((-400, 120)),
            width: 420.0,
            height: 500.5,
            maximized: false,
        };
        write_placement(&path, placement).unwrap();
        placement.width = 700.0;
        placement.maximized = true;
        write_placement(&path, placement).unwrap();
        assert_eq!(read_placement(&path), Some(placement));
        fs::remove_file(&path).unwrap();
        fs::remove_dir(&dir).unwrap();
    }
}
