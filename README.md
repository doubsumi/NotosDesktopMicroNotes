# NotosDesktopMicroNotes

[![Desktop checks](https://github.com/doubsumi/NotosDesktopMicroNotes/actions/workflows/ci.yml/badge.svg)](https://github.com/doubsumi/NotosDesktopMicroNotes/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**简体中文** | [English](README.en.md)

面向 Windows 和 Linux 的本地桌面任务便签，中文界面名为「南风备忘录」。启动后常驻桌面右下角，用最短的路径记录待办；任务、设置与附件全部保存在本机 SQLite 数据库，不需要账号，也不发网络请求。

当前版本 `0.2.5`，基于 Tauri 2、Rust、React 和 TypeScript。

<p align="center">
  <img src="docs/screenshots/index.png" width="720" alt="应用启动后常驻桌面右下角" />
</p>

## 主要功能

### 常驻桌面的小窗

窗口默认出现在主屏右下角，保留原生窗口行为的同时使用自定义标题栏：可置顶、最小化、调整大小，也能拖动标题栏移动。窗口面积按便签场景压缩到 414 × 360，不遮挡工作区。

### 四个任务面板

- **今日任务**：默认面板，汇集日常待办与所有未完成的其他任务，拥有独立的今日排序。
- **日常任务**：每天需要重复完成的固定事项。
- **其他任务**：一次性待办，可勾选完成，也能标记为未完成重新出现。
- **已完成任务**：按日期归档的历史完成记录。

### 日常任务每天自动更新

日常任务按系统本地日期自动刷新：跨天后重新回到今日列表，昨日完成状态写入历史。还可以只跳过今天（「今日取消此任务」），或直接停用整条日常任务（「取消此日常任务」），已记录的完成历史都会保留。

### 拖动改变任务顺序

按住卡片右侧的拖动按钮即可调整顺序，支持跨分类拖动，今日、日常、其他三个面板分别记忆各自的排序；子任务只在所属主任务下排序。排序结果写入数据库，重启后保持不变。

### Markdown 录入与阅读

「录入任务」打开居中的编辑窗口，标题必填、正文可选，编辑器基于 CodeMirror 6，带 Markdown 语法高亮，`Ctrl+Enter` 直接保存。右键「查看任务内容」打开居中的阅读窗口，以 GFM 渲染标题、列表、表格与引用；正文中的外部链接在默认浏览器中打开。

### 图片附件

正文支持直接拖入图片文件或粘贴剪贴板图片，支持 PNG、JPEG、GIF 与 WebP。图片作为附件保存在本地数据库，单张上限 5 MB，每个任务最多 8 张且合计不超过 15 MB。

### 子任务与备注

右键菜单可以给主任务添加一级子任务（显示为缩进卡片，拥有独立的完成状态），也可以添加一条显示在标题下方的简短备注。

### 外观与语言

- **自定义背景图**：在设置里选择本地图片，作为应用背景应用到所有窗口。
- **深浅色主题**：标题栏一键切换。
- **界面语言**：中文 / English 即时切换。
- **开机自启动**：设置中开关，登录系统后自动启动。

### 数据完全本地

所有数据存放在用户数据目录的 `desktop_micro_notes.sqlite3` 中，包含任务、完成历史、排序、偏好设置与图片附件，不依赖任何云服务。

## 界面预览

| 今日任务                                             | 录入任务                                                |
| ---------------------------------------------------- | ------------------------------------------------------- |
| <img src="docs/screenshots/today.png" width="360" /> | <img src="docs/screenshots/composer.png" width="420" /> |

| 任务内容                                              | 任务右键菜单                                        |
| ----------------------------------------------------- | --------------------------------------------------- |
| <img src="docs/screenshots/reader.png" width="420" /> | <img src="docs/screenshots/menu.png" width="420" /> |

<p align="center">
  <img src="docs/screenshots/settings.png" width="760" alt="设置面板" />
</p>

## 下载与安装

已构建的安装包发布在 [Releases](https://github.com/doubsumi/NotosDesktopMicroNotes/releases) 页面，Windows 与 Linux 使用同一版本号和同一份源码构建。

- **Windows x64 安装版**：`NotosDesktopMicroNotes_0.2.5_x64-setup.exe`，运行后按向导安装。
- **Windows x64 绿色版**：`NotosDesktopMicroNotes-0.2.5-windows-x64-portable.zip`，解压后直接运行 `NotosDesktopMicroNotes.exe`，免安装，附 `.sha256` 校验文件。
- **Linux x64**：`.deb`（`sudo dpkg -i` 安装）或 `.AppImage`（`chmod +x` 后直接运行）。

运行时需要 WebView2 Runtime（Windows 10/11 默认预装）或 WebKitGTK 4.1（多数桌面发行版已提供）。

> 安装包未做代码签名，Windows SmartScreen 或部分 Linux 发行版可能提示来源未知，请确认来源后再运行。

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

## 快速上手

打开应用后，今日任务面板会汇集日常待办与未完成的其他任务。点击「录入任务」打开居中的 Markdown 编辑窗口，填写标题和可选正文，点击「添加任务」或按 `Ctrl+Enter` 保存。图片可直接拖入正文，或粘贴剪贴板中的图片。右键任务卡片可完成、备注、加子任务、查看内容或移除任务。任务内容与状态保存在本机 SQLite 数据库中。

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
