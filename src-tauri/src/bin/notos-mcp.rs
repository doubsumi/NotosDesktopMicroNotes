fn main() -> std::process::ExitCode {
    match notos_desktop_micro_notes::mcp::run() {
        Ok(()) => std::process::ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("notos-mcp: {error}");
            std::process::ExitCode::FAILURE
        }
    }
}
