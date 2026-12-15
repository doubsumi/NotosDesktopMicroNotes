use tauri::{PhysicalPosition, WebviewWindow};

const WINDOW_MARGIN: f64 = 16.0;

pub(crate) fn place_main_window(window: &WebviewWindow) -> tauri::Result<()> {
    if !supports_window_position() {
        return Ok(());
    }

    let Some(monitor) = window.primary_monitor()? else {
        return Ok(());
    };
    let work_area = monitor.work_area();
    let scale_factor = monitor.scale_factor();
    let size = window
        .outer_size()?
        .to_logical::<f64>(window.scale_factor()?)
        .to_physical::<u32>(scale_factor);
    let margin = (WINDOW_MARGIN * scale_factor).round() as u32;
    window.set_position(PhysicalPosition::new(
        trailing_edge(
            work_area.position.x,
            work_area.size.width,
            size.width,
            margin,
        ),
        trailing_edge(
            work_area.position.y,
            work_area.size.height,
            size.height,
            margin,
        ),
    ))
}

pub(crate) fn supports_window_position() -> bool {
    #[cfg(target_os = "linux")]
    {
        let wayland = std::env::var_os("WAYLAND_DISPLAY").is_some_and(|value| !value.is_empty())
            || matches!(std::env::var("XDG_SESSION_TYPE").as_deref(), Ok("wayland"));
        !wayland
    }
    #[cfg(not(target_os = "linux"))]
    true
}

fn trailing_edge(origin: i32, available: u32, window: u32, margin: u32) -> i32 {
    let offset = available.saturating_sub(window).saturating_sub(margin);
    (i64::from(origin) + i64::from(offset)).min(i64::from(i32::MAX)) as i32
}

#[cfg(test)]
mod tests {
    use super::trailing_edge;

    #[test]
    fn aligns_inside_the_work_area() {
        assert_eq!(trailing_edge(0, 1040, 500, 16), 524);
        assert_eq!(trailing_edge(-1920, 1920, 720, 16), -736);
    }

    #[test]
    fn keeps_the_leading_edge_visible_when_space_is_tight() {
        assert_eq!(trailing_edge(32, 600, 720, 16), 32);
        assert_eq!(trailing_edge(32, 730, 720, 16), 32);
    }
}
