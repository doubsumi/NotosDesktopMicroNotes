# NotosDesktopMicroNotes

[![Desktop checks](https://github.com/doubsumi/NotosDesktopMicroNotes/actions/workflows/ci.yml/badge.svg)](https://github.com/doubsumi/NotosDesktopMicroNotes/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

面向 Windows 和 Linux 的本地桌面任务便签，中文界面名为「南风备忘录」。窗口常驻桌面一角，用最短的路径记录待办，所有数据保存在本机 SQLite 数据库中，不依赖账号与云服务。

当前版本 `0.2.5`，基于 Tauri 2、Rust、React 和 TypeScript。

<p align="center">
  <img src="docs/screenshots/today.png" width="360" alt="今日任务面板" />
</p>

## 功能特性

- **今日任务**：默认面板汇集日常待办与未完成的其他任务，可跨分类自由排序。
- **Markdown 录入**：居中编辑窗口支持 CodeMirror 高亮，`Ctrl+Enter` 保存，标题必填、正文可选。
- **图片附件**：支持拖入文件或粘贴剪贴板图片，附件随任务保存在本地数据库。
- **日常任务**：按系统本地日期刷新，可临时跳过当天或停用整个任务，保留历史完成记录。
- **任务层级**：主任务下可挂一级子任务，子任务拥有独立的完成状态与排序。
- **桌面优先**：置顶小窗、自定义标题栏、浅色/深色与背景外观设置、中英双语界面。
- **完全本地**：任务、偏好设置与附件均存于用户数据目录中的 SQLite 文件。

## 界面预览

| 录入任务                                                | 任务内容                                              |
| ------------------------------------------------------- | ----------------------------------------------------- |
| <img src="docs/screenshots/composer.png" width="360" /> | <img src="docs/screenshots/reader.png" width="360" /> |

| 右键操作                                            | 设置与关于                                              |
| --------------------------------------------------- | ------------------------------------------------------- |
| <img src="docs/screenshots/menu.png" width="360" /> | <img src="docs/screenshots/settings.png" width="360" /> |

## 下载与安装

已构建的安装包发布在 [Releases](https://github.com/doubsumi/NotosDesktopMicroNotes/releases) 页面。

- Windows x64：下载 `.exe`（NSIS 安装包）后直接运行。
- Linux x64：下载 `.deb` 或 `.AppImage`；AppImage 添加执行权限后可直接运行。

> 未签名的个人构建可能触发系统安全提示，请自行确认来源后再安装。

## 开发环境

- Node.js 24 LTS 和 `package.json` 指定的 pnpm 版本
- Rust stable、Cargo、Rustfmt 和 Clippy
- Windows 10/11 x64 安装 Visual Studio Build Tools 的 C++ 桌面开发工作负载、Windows SDK 和 WebView2 Runtime
- Linux x64 安装 WebKitGTK 4.1 及桌面构建依赖。以下命令对应 Ubuntu 24.04 的 CI 配置

```bash
sudo apt-get update
sudo apt-get install -y build-essential curl file pkg-config libssl-dev \
  libwebkit2gtk-4.1-dev libayatana-appindicator3-dev libxdo-dev librsvg2-dev patchelf
```

其他发行版的包名见 [Tauri 环境要求](https://v2.tauri.app/start/prerequisites/)。

## 启动与构建

在项目根目录运行 `pnpm install --frozen-lockfile`。脚本支持转发 Tauri CLI 参数。

| 环境               | 启动开发窗口          | 构建桌面程序                                    |
| ------------------ | --------------------- | ----------------------------------------------- |
| Windows PowerShell | `./scripts/dev.ps1`   | `./scripts/build.ps1 --no-bundle '--' --locked` |
| Linux Bash         | `bash scripts/dev.sh` | `bash scripts/build.sh --no-bundle -- --locked` |

可执行文件位于 `src-tauri/target/release/`。Windows 安装包可用 `pnpm tauri build --bundles nsis -- --locked` 构建，Linux 用 `pnpm tauri build --bundles deb,appimage -- --locked`。

## 静态检查与测试

在项目根目录运行以下命令。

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

[GitHub Actions 配置](.github/workflows/ci.yml)覆盖 Windows 和 Ubuntu 编译。推送版本标签时构建并保存对应平台的安装包。

## 使用说明

打开应用后，今日任务会汇集日常待办与未完成的其他任务。点击「录入任务」打开居中的 Markdown 编辑窗口，默认选择「其他任务」。填写标题和可选正文，点击「添加任务」或按 `Ctrl+Enter` 保存。可将图片文件拖入正文，或直接粘贴剪贴板图片。右键选择「查看任务内容」打开居中的阅览窗口。任务内容与状态保存在本机 SQLite 数据库中。

[实现记录](docs/implementation-notes.md)说明当前范围和验证环境，各里程碑的能力边界与关键取舍记录在其中。

## 项目结构

```text
src/                React 前端：窗口、任务、编辑器与应用设置
src-tauri/          Tauri 后端：窗口管理、SQLite 迁移与任务命令
scripts/            开发与构建脚本
.github/workflows/  Windows / Ubuntu 持续集成
```

## 贡献

欢迎提交 Issue 反馈问题或讨论需求。提交代码前请先运行上文的静态检查与测试命令，并保持 `pnpm format:check` 通过。

## 许可证

项目采用 [MIT 许可证](LICENSE)。
