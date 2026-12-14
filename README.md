# NotosDesktopMicroNotes

面向 Windows 和 Linux 的本地桌面任务便签。当前版本为 `0.2.1`，已建立 Tauri 2、Rust、React 和 TypeScript 的桌面工程。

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

## 开发进度

打开应用后，今日任务会汇集日常待办与未完成的其他任务。点击「录入任务」打开居中的 Markdown 编辑窗口，默认选择「其他任务」。填写标题和可选正文，点击「添加任务」或按 `Ctrl+Enter` 保存。可将图片文件拖入正文，或直接粘贴剪贴板图片。右键选择「查看任务内容」打开居中的阅览窗口。任务内容与状态保存在本机 SQLite 数据库中。

[实现记录](docs/implementation-notes.md)说明当前范围和验证环境。[设计与实现交接文档](docs/DesktopMicroNotes_设计与实现交接文档_v1.0.md)保留产品需求及 MVP 里程碑。

项目采用 [MIT 许可证](LICENSE)。
