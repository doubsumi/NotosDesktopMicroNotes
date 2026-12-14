# NotosDesktopMicroNotes

[![Desktop checks](https://github.com/doubsumi/NotosDesktopMicroNotes/actions/workflows/ci.yml/badge.svg)](https://github.com/doubsumi/NotosDesktopMicroNotes/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**English** | [简体中文](README.md)

A local-first desktop task notepad for Windows and Linux, shipped with the Chinese interface name 「南风备忘录」. It parks itself in the bottom-right corner of your desktop so a thought costs one click to capture. Tasks, settings and attachments all live in a local SQLite database: no account, no network requests.

Current version `0.2.5`, built with Tauri 2, Rust, React and TypeScript.

<p align="center">
  <img src="docs/screenshots/index.png" width="720" alt="The app sitting in the bottom-right corner after launch" />
</p>

## Features

### A small window that stays out of the way

The window opens at the bottom-right of the primary display. It keeps native window behaviour while drawing its own title bar: pin on top, minimize, resize, and drag the bar to move it. The footprint is compacted to 414 × 360 for notepad duty, so it never covers your workspace.

### Four task panels

- **Today**: the default panel. Collects daily chores and every unfinished one-off task, with its own ordering.
- **Daily**: recurring items you want to see every day.
- **Other**: one-off todos. Tick them complete, or reopen them later.
- **Completed**: history grouped by day.

### Daily tasks refresh by themselves

Daily tasks roll over with the local system date: they come back to Today after midnight, and the previous day's completion is written to history. You can skip a single day ("Cancel for today") or retire the task entirely ("Cancel this daily task") — recorded history is kept either way.

### Drag to reorder

Grab the handle on the right of any card to reorder it, including across categories. Today, Daily and Other remember their own ordering, and subtasks reorder inside their parent only. The order is persisted to SQLite, so it survives restarts.

### Markdown capture and reading

"New task" opens a centered editor: title required, body optional, powered by CodeMirror 6 with Markdown highlighting. Press `Ctrl+Enter` to save. Right-click a card and choose "View content" to open a centered reader that renders headings, lists, tables and quotes as GFM; links in the body open in your default browser.

### Image attachments

Drop image files into the body or paste from the clipboard. PNG, JPEG, GIF and WebP are supported. Images are stored as attachments inside the local database, limited to 5 MB per image, 8 images per task and 15 MB in total.

### Subtasks and notes

The context menu adds a first-level subtask (rendered as an indented card with its own completion state) or a short note shown under the title.

### Appearance and language

- **Custom background image**: pick a local image in Settings and it becomes the background of every window.
- **Light and dark theme**: one click in the title bar.
- **Interface language**: switch between Chinese and English instantly.
- **Launch at login**: toggle in Settings.

### Everything stays local

All data lives in `desktop_micro_notes.sqlite3` in the user data directory: tasks, completion history, ordering, preferences and image attachments. No cloud service involved.

## Screenshots

| Today                                                | New task                                                |
| ---------------------------------------------------- | ------------------------------------------------------- |
| <img src="docs/screenshots/today.png" width="360" /> | <img src="docs/screenshots/composer.png" width="420" /> |

| Task content                                          | Context menu                                        |
| ----------------------------------------------------- | --------------------------------------------------- |
| <img src="docs/screenshots/reader.png" width="420" /> | <img src="docs/screenshots/menu.png" width="420" /> |

<p align="center">
  <img src="docs/screenshots/settings.png" width="760" alt="Settings panel" />
</p>

## Download and install

Builds are published on the [Releases](https://github.com/doubsumi/NotosDesktopMicroNotes/releases) page. Windows and Linux packages are built from the same source with the same version number.

- **Windows x64 installer**: `NotosDesktopMicroNotes_0.2.5_x64-setup.exe`, run the wizard.
- **Windows x64 portable**: `NotosDesktopMicroNotes-0.2.5-windows-x64-portable.zip`, unzip and run `NotosDesktopMicroNotes.exe`, no installation; a `.sha256` file is included.
- **Linux x64**: `.deb` (`sudo dpkg -i`) or `.AppImage` (`chmod +x`, then run).

A WebView2 Runtime (preinstalled on Windows 10/11) or WebKitGTK 4.1 (available in most desktop distributions) is required at runtime.

> The packages are not code-signed, so Windows SmartScreen or some Linux distributions may warn about an unknown publisher. Verify the source before running them.

## Development requirements

- Node.js 24 LTS and the pnpm version pinned in `package.json`
- Rust stable with Cargo, Rustfmt and Clippy
- Windows 10/11 x64 with the "Desktop development with C++" workload of Visual Studio Build Tools, the Windows SDK and WebView2 Runtime
- Linux x64 with WebKitGTK 4.1 and desktop build dependencies. The commands below match the Ubuntu 24.04 CI configuration

```bash
sudo apt-get update
sudo apt-get install -y build-essential curl file pkg-config libssl-dev \
  libwebkit2gtk-4.1-dev libayatana-appindicator3-dev libxdo-dev librsvg2-dev patchelf
```

Package names for other distributions are listed in the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

## Run and build

Run `pnpm install --frozen-lockfile` in the project root. The scripts forward Tauri CLI arguments.

| Platform           | Start the dev window  | Build the desktop app                           |
| ------------------ | --------------------- | ----------------------------------------------- |
| Windows PowerShell | `./scripts/dev.ps1`   | `./scripts/build.ps1 --no-bundle '--' --locked` |
| Linux Bash         | `bash scripts/dev.sh` | `bash scripts/build.sh --no-bundle -- --locked` |

The executable lands in `src-tauri/target/release/`. Build a Windows installer with `pnpm tauri build --bundles nsis -- --locked`, and Linux bundles with `pnpm tauri build --bundles deb,appimage -- --locked`.

## Checks and tests

Run the following in the project root.

```text
pnpm format:check
pnpm lint
pnpm test
pnpm build
cargo fmt --manifest-path src-tauri/Cargo.toml --all --check
cargo check --manifest-path src-tauri/Cargo.toml --locked
cargo clippy --manifest-path src-tauri/Cargo.toml --locked --all-targets --all-features -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml --locked
```

The [GitHub Actions workflow](.github/workflows/ci.yml) builds on Windows and Ubuntu, and packages installers for each platform when a version tag is pushed.

## Quick start

After launch, the Today panel collects daily chores and unfinished one-off tasks. Click "New task" to open the centered Markdown editor, fill in a title and an optional body, then click "Add task" or press `Ctrl+Enter`. Images can be dropped into the body or pasted from the clipboard. Right-click a card to complete it, add a note or subtask, view its content, or remove it. Everything is stored in the local SQLite database.

[Implementation notes](docs/implementation-notes.md) describe the current scope and verification environment, with the boundaries and trade-offs of each milestone.

## Project layout

```text
src/                React frontend: windows, tasks, editor and settings
src-tauri/          Tauri backend: window management, SQLite migrations, task commands
scripts/            Development and build scripts
.github/workflows/  Windows / Ubuntu continuous integration
```

## Contributing

Issues are welcome for bugs and feature discussions. Before sending code, run the checks and tests listed above and keep `pnpm format:check` green.

## License

Released under the [MIT License](LICENSE).
