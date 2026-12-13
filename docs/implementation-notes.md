# 实现记录

## M0 工程骨架

- 工程显示名称为 **NotosDesktopMicroNotes**，应用 ID 为 `com.notos.desktopmicronotes`。交接文档保留原始标题和暂定工程名，便于追溯基线。
- 窗口默认 720 × 500 logical px，最小 600 × 400 logical px，使用 Windows 和 Linux 原生窗口装饰。
- 主 WebView 的 capability 仅匹配 `main` 窗口，初始权限列表为空。运行时 CSP 使用本地资源，开发配置允许本地 Vite 热更新连接。
- 应用图标使用黑白圆角矩形、勾选符号和两条短线。[源图](../src-tauri/app-icon.png)可通过 `pnpm tauri icon src-tauri/app-icon.png` 重新生成各平台资源。
- Windows x64 本地使用项目目录内的 Rust GNU 和 MinGW 工具链验证调试构建。GNU 链接器报告多个非默认 Windows manifest，仍生成包含图标资源的可执行文件。Windows CI 使用 MSVC。
- 前端格式、lint、类型检查、构建及两项配置测试通过。Rustfmt、Cargo check、Clippy 和两项定位逻辑测试通过。
- Linux 构建和桌面运行待验证。GitHub Actions 已配置 Ubuntu 24.04 构建。

## M1 窗口集成

- 首次显示窗口前，Windows 和 X11 尝试按主显示器工作区和缩放比例定位到右下方。遇到 Wayland 会使用合成器默认位置。
- 位置、置顶、拖动、调整尺寸和图标显示由用户在桌面应用中验收。
- 托盘、单实例和窗口状态持久化仍待实现。

## 白色界面与 Markdown 快速记录

- 纯白自定义标题栏和双栏工作区用留白区分。主窗口只开放标题栏操作所需的 Tauri 窗口权限。
- 主动提交后，顶层 Markdown 列表项和可独立阅读的文本行分别生成任务。子列表、代码块和表格保持整体，GFM 列表的勾选状态映射到任务右侧复选框。新批次排在顶部，同批次按输入顺序排列。
- Rust 以事务批量写入任务，通过 SQLite 持久化任务和完成状态。数据库部署在 Tauri 用户数据目录。正文编辑与草稿保存待实现。

## 紧凑窗口与任务操作

- Linux Mint Sticky 的单栏默认窗口是 250 × 200，Xfce Notes 是 300 × 380。应用需要同时容纳录入区和任务区，因此默认采用 540 × 360 logical px，最小 460 × 320。默认面积比原来的 720 × 500 减少 46%。[Linux Mint Sticky 配置](https://github.com/linuxmint/sticky/blob/master/usr/share/glib-2.0/schemas/org.x.sticky.gschema.xml) · [Xfce Notes 源码](https://gitlab.xfce.org/panel-plugins/xfce4-notes-plugin/-/blob/master/lib/window.vala)
- 右键菜单提供完成切换、添加或编辑 Markdown 备注，以及给主任务添加一级子任务。子任务作为下方的独立卡片，完成状态单独记录。
- 备注使用原有 SQLite 字段。数据库版本 2 为子任务增加可空的父任务外键，已有任务在迁移后作为主任务保留。

## 日常任务与完成历史

- 数据库版本 3 将已有任务迁入「其他任务」。新建任务默认选「日常任务」。子任务继承主任务的分类，并拥有独立的完成记录。
- 日常任务按系统本地日期刷新。「取消此任务」仅跳过今天，「取消此日常任务」停用该任务及其子任务，并保留已记录的每日完成历史。「其他任务」的取消将所选任务及其子任务移出列表。
- 拖动顺序保存在 SQLite。主任务在同一分类中排序，子任务在同一主任务下排序。「日常任务」面板始终将「其他任务」放在下方。

## 任务标题和正文

- 每次提交创建一条任务。标题必填，Markdown 正文可选。卡片的任务内容区只显示标题，正文从右键菜单打开。原有独立备注继续显示在标题下方。
- 数据库版本 4 为旧任务从正文首行生成标题，并保留原始 Markdown。图片以 SQLite 附件保存，打开详情时随正文读取。
- 支持从文件选择或剪贴板嵌入 PNG、JPEG、GIF 和 WebP。每张最多 5 MB，每个任务最多 8 张且总计最多 15 MB。远程图片显示替代文字，HTTP 和 HTTPS 链接在默认浏览器打开。
