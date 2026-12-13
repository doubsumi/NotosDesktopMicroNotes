# DesktopMicroNotes — 设计与实现交接文档

> **文档类型：** 产品需求 + 概要设计 + 技术实现规范 + Codex 开发交接  
> **版本：** 1.0  
> **日期：** 2026-12-14  
> **目标平台：** Windows 10/11、主流 Linux 桌面环境  
> **技术路线：** Tauri 2 + Rust + React + TypeScript + SQLite  
> **项目定位：** 免费、开源、本地优先、绿色便携的极简桌面任务便签

---

## 0. 给 Codex 的执行说明

本文件是本项目第一阶段的产品和工程基线。开始开发前，请完整阅读本文件，并将其中的 **MUST / SHOULD / MAY** 作为实现优先级依据。

### 0.1 开发目标

交付一个真正可运行的 Windows/Linux 桌面应用，而不是网页 Demo。应用以一张小尺寸、可拖动、默认置顶的桌面便签形式存在。用户可以快速输入或粘贴 Markdown 内容，将其提交为独立任务；每个任务具有独立完成状态和独立备注。

### 0.2 执行原则

1. 先搭建可运行的 Tauri 2 项目骨架，再逐步实现功能；不要一次性生成大量未经验证的代码。
2. 按本文的里程碑顺序开发。每个里程碑完成后，运行格式检查、静态检查、单元测试和构建检查。
3. 不得以网页浏览器运行成功代替 Windows/Linux 桌面端验收。
4. 不得把所有逻辑写在 React 组件中；持久化、系统托盘、窗口控制、自启动和平台差异必须由 Rust 层负责。
5. 不得将 SQLite 查询、任意文件访问或 Shell 执行能力直接暴露给前端。前端只能调用本文定义的窄范围 Tauri Commands。
6. 不得擅自引入登录、云同步、遥测、广告、联网服务或复杂任务管理功能。
7. 依赖版本使用当前兼容的 Tauri 2 / Rust stable / Node LTS；提交 `Cargo.lock` 和前端 lockfile。插件应先确认与当前 Tauri 2 版本兼容，不要照抄过时示例。
8. 每次提交任务、编辑任务、编辑备注、删除任务和切换完成状态，都必须有持久化结果；不能只更新前端状态。
9. 遇到 Wayland 无法由应用控制窗口绝对位置的限制时，必须按本文的降级策略实现，不能通过虚假成功状态掩盖限制。
10. 如果实现过程中发现本文与当前 Tauri API 不一致，优先查阅当前官方文档并采用兼容实现，同时更新 `docs/implementation-notes.md` 记录原因。

### 0.3 首轮交付要求

第一轮不要追求完整视觉打磨。优先交付：

- Windows 和至少一个 Linux 环境可以启动应用；
- 主窗口、托盘、显示/隐藏和退出行为可靠；
- 可以创建、完成、编辑和删除任务；
- 每个任务有独立备注；
- SQLite 数据重启后仍然存在；
- Markdown 输入和显示正常；
- 基础窗口拖动、尺寸调整和位置记忆可用；
- 有自动化测试和清晰的运行说明。

---

# 第一部分：产品需求分析

## 1. 产品概述

### 1.1 产品名称

暂定工程名称：**DesktopMicroNotes**。  
中文描述：**极简桌面任务便签**。

名称仅作为仓库、应用 ID 和开发阶段标识，正式品牌名称可在后续确定。

### 1.2 产品定义

DesktopMicroNotes 是一个常驻桌面的微型任务捕获工具。它不是完整的笔记软件，也不是项目管理系统，而是一张随时可用的数字便签：用户在左侧快速记录内容，提交后右侧形成任务卡片；用户可以勾选完成，并在任务下方补充独立备注。

### 1.3 核心价值

- **低操作成本：** 打开窗口即可输入，不需要先创建项目、笔记本或分类。
- **输入即任务：** 一次提交形成一个独立任务对象。
- **内容与状态分离：** 任务正文、完成状态和任务备注彼此独立。
- **桌面常驻：** 托盘驻留、窗口置顶、可拖动、可调整尺寸。
- **本地优先：** 不依赖网络和账号，数据由用户掌控。
- **绿色便携：** 不要求管理员权限，不安装后台服务，不强制写系统级配置。

### 1.4 产品原则

1. 简洁优先于功能数量。
2. 快速捕获优先于复杂组织。
3. 本地可靠性优先于云端便利性。
4. Windows/Linux 的核心业务行为保持一致。
5. 系统能力存在平台差异时，明确提示并优雅降级。
6. 默认行为安全、可逆、不会静默丢失用户内容。

## 2. 目标用户与使用场景

### 2.1 目标用户

- 希望在桌面随手记录临时事项的个人用户。
- 软件工程师、技术人员和知识工作者。
- 不希望为简单待办使用复杂项目管理软件的用户。
- 偏好 Markdown、本地数据和开源软件的用户。

### 2.2 典型场景

**场景 A：快速记录**  
用户想到一件事，打开桌面便签，在左侧输入“检查本周构建失败的 CI 日志”，按 `Ctrl+Enter`，右侧出现一个未完成任务。

**场景 B：粘贴一段内容**  
用户将一段文字或 Markdown 粘贴到输入区，提交后形成一个任务。默认保留整段内容，不自动按换行拆成多个任务。

**场景 C：补充任务上下文**  
用户展开任务，在备注区记录链接、命令、背景信息或处理步骤。备注属于该任务，不会与其他任务混淆。

**场景 D：完成任务**  
用户勾选完成框，任务进入“已完成”分组；需要时可以重新打开并取消完成状态。

**场景 E：桌面常驻**  
用户关闭主窗口时，应用隐藏到系统托盘而不是退出。用户可以从托盘再次打开窗口，或明确选择退出。

## 3. MVP 范围与非目标

### 3.1 MVP 必须包含（P0）

- Windows 10/11 x64 支持。
- Linux x64 桌面支持，至少覆盖 Ubuntu/Debian 系、GNOME 和 KDE 的基础运行验证。
- Tauri 2 桌面程序，不是仅供浏览器访问的 Web 应用。
- 一个主便签窗口，默认小尺寸、置顶、可拖动、可调整大小。
- 首次启动时尽可能将窗口放在主显示器右下区域；Windows 必须尽量避开任务栏工作区。
- 记忆窗口位置和尺寸；多显示器变化后不得让窗口永久跑到屏幕外。
- 系统托盘：显示、隐藏、新建任务、退出。
- 关闭按钮默认隐藏窗口到托盘；退出必须通过明确的退出命令。
- 左侧 Markdown 输入区。
- 一次提交创建一个独立任务，默认新任务位于待办列表顶部。
- `Ctrl+Enter` 提交；点击按钮也可提交。
- 多行粘贴默认作为一条任务，不自动按行拆分。
- 右侧任务列表，任务有完成勾选框。
- 每个任务有独立 Markdown 备注，可展开/折叠。
- 任务正文和备注可编辑。
- 自动保存任务正文和备注；未提交的输入草稿也要本地保存。
- 任务状态、任务内容、备注在重启后保留。
- SQLite 本地数据库、数据库版本迁移。
- 系统主题 / 浅色 / 深色三种主题模式。
- 可选开机自启动（默认关闭）。
- 数据导出与导入（JSON 格式，需有覆盖确认和错误提示）。
- 单实例运行，重复启动时唤醒已有窗口。
- MIT 许可证、基础开发文档、Windows/Linux 构建说明。

### 3.2 应当包含（P1）

- 已完成任务折叠显示。
- 任务删除采用软删除或可撤销操作，避免误删。
- 任务备注展开状态仅在当前会话保持即可，不要求持久化。
- 任务列表滚动、空状态、保存失败提示。
- 窗口尺寸和位置记忆。
- 基础键盘可访问性和焦点状态。
- 日志文件用于诊断，不记录任务正文和备注内容。

### 3.3 明确不在 MVP 内

- 用户账户、登录、云同步、跨设备同步。
- 团队协作、分享、评论、多人编辑。
- 项目、工作区、复杂文件夹、标签体系。
- 日历、复杂提醒、重复任务、甘特图、看板。
- 优先级、截止日期、子任务、多层级任务。
- AI 总结、AI 拆分任务、MCP 或插件系统。
- 网络抓取、远程图片、第三方服务集成。
- 复杂富文本编辑器或类 Notion 块编辑器。
- 自动按每一行/每一个换行拆分任务。

这些内容即使未来可能有价值，也不得影响 MVP 的架构简洁性。

## 4. 核心交互规则

### 4.1 一次提交对应一个任务

**关键定义：** “每次输入或粘贴一个内容后，右侧自动生成任务”在产品行为中解释为：用户完成一次内容输入，并主动提交后，右侧生成一个任务。不能在每次键盘输入事件时创建任务。

提交方式：

- 点击“添加任务”按钮；
- 或按 `Ctrl+Enter`（macOS 将来如被支持再映射为 `Cmd+Enter`）。

提交规则：

1. 空白内容不允许提交。
2. 保留正文 Markdown 原文和内部换行。
3. 不因自动保存草稿而创建任务。
4. 提交成功后清空输入区，并将焦点保留在输入区。
5. 新任务插入待办列表顶部。
6. 任务默认未完成、备注为空。
7. 如果创建失败，不得清空输入区；保留文本并提示用户。

### 4.2 多行粘贴

默认将完整粘贴内容作为**一个任务**。例如，粘贴三行命令或一段 Markdown，不得自动创建三个任务。

未来可以增加显式的“按行拆分”命令，但不属于 MVP，不得作为默认行为。

### 4.3 Markdown 内容

- 输入端采用 Markdown 源码编辑方式，不做复杂 WYSIWYG。
- 任务正文和备注都支持 Markdown。
- MVP 至少支持标题、段落、粗体、斜体、删除线、行内代码、代码块、链接、引用、无序/有序列表和 GFM 表格。
- 可支持 GFM 任务列表语法，但任务卡片外层的完成状态仍由应用自己的任务勾选框控制。
- Markdown 中的 HTML 默认不执行、不渲染原始 HTML。
- 不加载远程脚本、远程样式和远程图片。

### 4.4 任务卡片

每个任务卡片包含：

- 外层完成勾选框；
- Markdown 正文预览；
- 备注展开/折叠入口；
- 编辑正文入口；
- 删除入口。

默认折叠状态展示正文前若干行，避免一个长任务占满列表。展开后展示完整 Markdown 渲染结果和备注编辑区。

### 4.5 备注

- 每个任务最多一个独立备注字段；备注内部可写多行 Markdown。
- 备注不创建新的任务。
- 备注为空时显示“添加备注”提示。
- 备注编辑采用自动保存，建议输入停止 400–600 ms 后保存；窗口关闭或应用退出前应尽力 flush 未保存内容。
- 如果保存失败，保留编辑器内容并展示错误状态，不得静默丢弃。

### 4.6 完成与撤销

- 点击勾选框将任务设为完成，记录 `completed_at`。
- 取消勾选时恢复为未完成，清空 `completed_at`。
- 已完成任务进入“已完成”分组，默认折叠。
- 状态更新失败时恢复界面状态，提示用户。

### 4.7 删除

MVP 使用软删除：设置 `deleted_at`，正常列表不再展示。无需在主窗口中实现复杂回收站；数据导出时可明确选择是否包含已删除项。至少提供短暂的“撤销删除”提示，避免误操作。

## 5. 窗口与视觉需求

### 5.1 初始尺寸建议

以下数值是设计初值，不是不可更改的硬编码：

- 默认尺寸：约 `720 × 500` logical px。
- 最小尺寸：约 `600 × 400` logical px。
- 默认布局：左侧输入区约占 43%，右侧任务区约占 57%。
- 顶部工具栏高度约 42–48 px。
- 两栏之间使用细分隔线或轻微间距。

用户可自由调整尺寸。窗口改变大小后，左右栏应保持合理比例，并允许内容区独立滚动。

### 5.2 视觉语言

整体风格：简约、现代、优雅、低干扰、轻量。

建议：

- 中性色为主，少量强调色用于主操作和完成状态。
- 圆角克制，不要把每个元素都做成大型胶囊。
- 微弱阴影和细边框，避免厚重拟物效果。
- 字体层级清晰，任务正文优先于装饰元素。
- 任务完成后降低视觉权重，但仍保持可读。
- 浅色和深色主题都要有完整配色 token。
- 动画仅用于窗口显示、任务完成、备注展开等少数场景，控制在 120–200 ms 左右，并尊重系统减少动态效果设置（可检测时）。

### 5.3 布局草图

```text
┌─────────────────────────────────────────────────────────────────────┐
│  DesktopMicroNotes                                  ─   □   ×        │
├───────────────────────────────┬─────────────────────────────────────┤
│  QUICK INPUT                  │  MY TASKS                      03   │
│                               │                                     │
│  Markdown editor              │  ○  整理 NDSA 性能测试报告          │
│                               │     添加备注                         │
│  # Task title                 │                                     │
│  补充任务描述……               │  ○  检查 Linux 构建                  │
│                               │     备注：测试 GNOME / KDE           │
│                               │                                     │
│                               │  ✓  更新 Agent 设计文档              │
│                               │                                     │
│                               │  已完成 (1)                          │
│                               │                                     │
│                               │                                     │
│  [添加任务  Ctrl+Enter]       │                                     │
└───────────────────────────────┴─────────────────────────────────────┘
```

这只是功能布局草图。实际 UI 应进一步打磨，但不应变成网页仪表板。

### 5.4 窗口装饰与拖动

优先评估 Tauri 自定义标题栏（无系统装饰）以统一视觉；但必须保证 Windows 与 Linux 的拖动、调整大小、焦点和窗口控制稳定。如果无边框窗口在某个平台导致调整大小或系统交互不可靠，则该平台允许回退原生装饰，而不是牺牲可用性。

拖动区域必须与按钮、输入框、任务列表交互区隔离。不能让用户在编辑文本时误触窗口拖动。

### 5.5 置顶与隐藏

- 默认 `alwaysOnTop = true`。
- 托盘提供显示/隐藏。
- 主窗口关闭请求默认拦截为隐藏。
- 托盘“退出”才结束进程。
- 需要在系统不支持托盘或托盘初始化失败的环境中提供安全降级，不能造成应用隐藏后无法找回。

## 6. 非功能需求

### 6.1 可靠性

- 任务和备注以 SQLite 为持久化事实来源。
- 前端状态不能成为唯一数据副本。
- 写操作使用事务或原子更新。
- 数据库开启合理的 busy timeout；可启用 WAL 模式。
- 应用异常退出后，已完成事务的数据应保留。
- 数据库迁移失败时不得继续以不兼容结构写入。

### 6.2 性能

- 应用空闲时不得持续轮询数据库或屏幕状态。
- 不应在每次键盘输入时执行数据库写入；采用短防抖保存草稿。
- 任务列表采用合理的列表渲染，避免任务数量增加后所有卡片无差别重复渲染。
- Markdown 预览仅渲染当前可见/展开的内容或采用 memoization。
- 不嵌入完整 Chromium；使用 Tauri 系统 WebView。
- 首版不承诺一个绝对安装包大小指标，记录 Windows/Linux 包体、启动耗时和空闲内存，基于实测优化。

### 6.3 隐私和安全

- 不联网，不收集遥测，不上传任务内容。
- 默认不执行 Markdown 原始 HTML。
- 不允许前端任意调用 Shell。
- Tauri capabilities 只授予当前窗口所需权限。
- SQLite 路径由 Rust 层决定，前端不能传入任意数据库文件路径。
- 日志不得写入用户任务正文、备注、草稿或导出的敏感内容。
- 导入 JSON 必须验证 schemaVersion、数据类型、字段长度和数量限制。

### 6.4 可维护性

- Rust 层分离 command、service、repository、platform。
- React 层分离页面、组件、hooks、数据访问和样式。
- 数据库结构采用版本化 migration。
- 重要的系统行为有单元测试或手动验收用例。
- 依赖选择保持克制，禁止为了单一小功能引入大型框架。

### 6.5 开源与许可

- 项目自身采用 **MIT License**。
- 每个第三方依赖都必须核对许可证兼容性。
- 发布前生成或维护依赖清单（SBOM 可在后续版本加入）。
- 不复制使用许可证不兼容的现有项目代码或资源。

---

# 第二部分：技术概要设计

## 7. 技术栈决策

### 7.1 已确定方案

| 层次 | 技术 | 责任 |
|---|---|---|
| 桌面容器 | Tauri 2 | 窗口、系统托盘、生命周期、跨平台打包 |
| 系统后端 | Rust stable | 系统集成、命令接口、数据访问、平台适配 |
| UI | React + TypeScript | 窗口界面和交互 |
| 构建工具 | Vite | 前端开发与生产构建 |
| 数据库 | SQLite | 任务、备注、设置、草稿 |
| SQLite 接入 | Rust `rusqlite` | 由后端封装数据库，避免前端直接访问 SQL |
| Markdown 编辑 | CodeMirror 6 Markdown | 源码编辑体验 |
| Markdown 渲染 | `react-markdown` + `remark-gfm` | 任务与备注预览 |
| 图标 | `lucide-react` | 统一线性图标 |
| 样式 | CSS variables + CSS Modules 或分层 CSS | 主题与组件样式 |
| 自动化测试 | Rust tests + Vitest + React Testing Library | 后端和 UI 单测 |

### 7.2 为什么选择 Tauri 2

- 不需要像 Electron 一样内置完整 Chromium，能降低应用体积和资源开销。
- Rust 适合封装窗口、托盘、自启动、文件路径和数据库等系统能力。
- React/TypeScript 可以较快地完成精致的桌面 UI。
- 前后端边界清晰，后期可以独立替换 UI 或系统实现。

必须接受的现实：Tauri 在 Windows 使用 WebView2，在 Linux 使用 WebKitGTK。不同操作系统的 WebView 行为并非完全一致，Linux 发行版也存在 WebKitGTK 依赖差异。因此必须做真实桌面环境测试，不能只看浏览器截图。

### 7.3 依赖原则

Rust 端建议依赖：

- `tauri` 2.x
- `serde` / `serde_json`
- `rusqlite`（建议启用 bundled SQLite，保证 SQLite 版本和构建行为更一致；评估包体后再决定）
- `uuid`
- `time` 或 `chrono`（统一使用 UTC 时间戳）
- `thiserror`
- `tauri-plugin-autostart`
- `tauri-plugin-single-instance`
- 可选 `tauri-plugin-log`

前端建议依赖：

- `react` / `react-dom`
- `typescript`
- `vite`
- `@tauri-apps/api`
- CodeMirror 6 对应包（只引入 Markdown 编辑必需模块）
- `react-markdown`
- `remark-gfm`
- `lucide-react`
- `vitest`、`@testing-library/react`、`@testing-library/user-event`

不建议第一版加入：Redux Toolkit、完整 UI 组件库、大型富文本引擎、React Query、复杂路由、服务端框架。

### 7.4 Rust 版本

Tauri 2 插件的最低 Rust 版本会随插件版本变化。当前官方 Autostart、Single Instance、Window State 等插件文档列出的最低要求已达到 Rust 1.94；本项目应使用当前 Rust stable，提交 `Cargo.lock`，并在 CI 中验证。不要硬编码已经过时的旧版本要求。

## 8. 系统架构

### 8.1 架构图

```mermaid
flowchart TB
    subgraph UI[React + TypeScript 前端]
        APP[App Shell]
        COMPOSER[Markdown Composer]
        LIST[Task List]
        CARD[Task Card]
        NOTE[Note Editor]
        SETTINGS[Settings]
        STATE[UI State / Hooks]
        IPC[Tauri Command Client]
        APP --> COMPOSER
        APP --> LIST
        LIST --> CARD
        CARD --> NOTE
        APP --> SETTINGS
        COMPOSER --> STATE
        LIST --> STATE
        NOTE --> STATE
        SETTINGS --> STATE
        STATE --> IPC
    end

    subgraph BACKEND[Tauri 2 + Rust]
        CMD[Commands / DTO Validation]
        SVC[Application Services]
        REPO[Repositories]
        DB[(SQLite)]
        WINDOW[Window & Lifecycle]
        TRAY[System Tray]
        AUTO[Autostart Adapter]
        PLATFORM[Platform Adapter]
        CMD --> SVC
        SVC --> REPO
        REPO --> DB
        WINDOW --> PLATFORM
        TRAY --> WINDOW
        AUTO --> PLATFORM
    end

    IPC <--> CMD
```

### 8.2 责任边界

**React 前端负责：**

- 展示任务和备注；
- 编辑 Markdown；
- 输入校验和友好错误展示；
- 交互状态（展开、折叠、焦点、草稿输入）；
- 通过 typed API 调用 Rust Commands。

**Rust 后端负责：**

- 所有持久化操作；
- 创建任务 ID 和时间戳；
- SQLite 初始化、迁移、事务和备份导入导出；
- 系统托盘、单实例和关闭行为；
- 开机自启动；
- 窗口显示、隐藏、置顶和位置；
- 平台差异检测与降级；
- 安全校验和日志。

**禁止：**

- React 组件直接拼 SQL；
- 将数据库绝对路径放入前端常量；
- 前端通过 Shell 命令管理自启动；
- 用 localStorage 代替 SQLite 保存任务；
- 将所有功能集中进一个 `main.rs` 或一个超大 React 组件。

## 9. 前端模块设计

### 9.1 页面组件

建议组件树：

```text
App
├── AppShell
│   ├── WindowHeader
│   │   ├── AppBrand
│   │   ├── ThemeControl
│   │   └── WindowControls
│   ├── Workspace
│   │   ├── ComposerPane
│   │   │   ├── PaneHeading
│   │   │   ├── MarkdownComposer
│   │   │   └── SubmitTaskButton
│   │   └── TaskPane
│   │       ├── TaskPaneHeader
│   │       ├── ActiveTaskList
│   │       │   └── TaskCard
│   │       │       ├── TaskCheckbox
│   │       │       ├── MarkdownPreview
│   │       │       ├── TaskActions
│   │       │       └── TaskNoteEditor
│   │       └── CompletedTaskSection
│   ├── SettingsPopover
│   └── ToastRegion
```

### 9.2 前端状态

建议采用轻量 `useReducer` + Context，或小型 Zustand store（二选一即可，不需要两套并存）。

状态建议：

- `tasks`: 最近从后端加载的任务列表；
- `composerDraft`: 左侧未提交草稿；
- `expandedTaskIds`: 当前展开的任务；
- `editingTaskId`: 当前正在编辑正文的任务；
- `settings`: 主题、自启动状态等；
- `loadingState`: 初始化和操作状态；
- `errorState`: 当前错误提示。

业务数据必须以 Rust/SQLite 为最终事实来源。前端可以乐观更新，但写入失败必须回滚或重新从后端加载。

### 9.3 Markdown 编辑和渲染

- CodeMirror 6 作为源码编辑器；不建设自定义富文本编辑器。
- Markdown 预览由 `react-markdown` + `remark-gfm` 负责。
- 不启用 `rehype-raw`；不要让用户输入的 HTML 直接进入 DOM。
- 链接仅允许安全协议；外部链接通过明确的外部打开机制处理。
- 代码块应保持可读、可选中、可复制。
- 主题 CSS 应同时适配编辑器和预览区域。

### 9.4 自动保存策略

- 左侧未提交草稿：建议 500 ms 防抖写入 `app_state`。
- 任务正文编辑：建议 400–600 ms 防抖；失焦时立即保存。
- 任务备注编辑：建议 400–600 ms 防抖；失焦时立即保存。
- 应用退出前执行 flush；不能仅依赖 React unmount。
- 每个编辑区域维护 `dirty` 状态，只有保存成功才清除。
- 保存失败应显示“未保存”状态和重试机会。

## 10. Rust 后端模块设计

### 10.1 模块分层

```text
src-tauri/src/
├── main.rs
├── lib.rs
├── app_state.rs
├── commands/
│   ├── mod.rs
│   ├── task_commands.rs
│   ├── settings_commands.rs
│   ├── window_commands.rs
│   └── backup_commands.rs
├── domain/
│   ├── mod.rs
│   ├── task.rs
│   ├── settings.rs
│   └── errors.rs
├── services/
│   ├── mod.rs
│   ├── task_service.rs
│   ├── settings_service.rs
│   └── backup_service.rs
├── persistence/
│   ├── mod.rs
│   ├── database.rs
│   ├── migrations.rs
│   ├── task_repository.rs
│   └── settings_repository.rs
└── platform/
    ├── mod.rs
    ├── autostart.rs
    ├── window.rs
    ├── tray.rs
    ├── data_directory.rs
    ├── windows.rs
    ├── linux.rs
    └── wayland.rs
```

### 10.2 Commands

所有 command 的输入、输出均使用明确 DTO，不能直接把 SQLite Connection 或内部 Repository 对象暴露给前端。

建议最小 API：

| Command | 输入 | 返回 | 用途 |
|---|---|---|---|
| `initialize_app` | 无 | `AppInitDto` | 初始化配置、草稿、任务和启动状态 |
| `list_tasks` | `TaskQueryDto` | `Vec<TaskDto>` | 获取任务列表 |
| `create_task` | `CreateTaskDto` | `TaskDto` | 创建任务 |
| `update_task_content` | `UpdateTaskContentDto` | `TaskDto` | 更新任务正文 |
| `update_task_note` | `UpdateTaskNoteDto` | `TaskDto` | 更新备注 |
| `set_task_completed` | `SetTaskCompletedDto` | `TaskDto` | 切换完成状态 |
| `delete_task` | `DeleteTaskDto` | `TaskDto` | 软删除任务 |
| `restore_task` | `RestoreTaskDto` | `TaskDto` | 撤销删除 |
| `save_composer_draft` | `SaveDraftDto` | `void` | 保存左侧草稿 |
| `get_settings` | 无 | `AppSettingsDto` | 读取设置 |
| `update_settings` | `UpdateSettingsDto` | `AppSettingsDto` | 更新设置 |
| `set_autostart` | `enabled: bool` | `AutostartStatusDto` | 开启/关闭自启动 |
| `export_data` | `ExportOptionsDto` | `ExportResultDto` | 导出 JSON |
| `import_data` | `ImportOptionsDto` | `ImportResultDto` | 导入 JSON |
| `show_main_window` | 无 | `void` | 显示并聚焦主窗口 |
| `hide_main_window` | 无 | `void` | 隐藏主窗口 |
| `toggle_main_window` | 无 | `void` | 切换显示状态 |

注意：`initialize_app` 不应在每次窗口聚焦时重新执行；只在应用启动或 UI 初始化时调用。

### 10.3 DTO 示例

```typescript
export interface TaskDto {
  id: string;
  contentMarkdown: string;
  noteMarkdown: string;
  completed: boolean;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  sortOrder: number;
}

export interface CreateTaskDto {
  contentMarkdown: string;
}

export interface UpdateTaskContentDto {
  id: string;
  contentMarkdown: string;
}

export interface UpdateTaskNoteDto {
  id: string;
  noteMarkdown: string;
}
```

前后端字段命名统一使用 camelCase；Rust 内部结构可使用 snake_case，并通过 Serde 映射。

### 10.4 错误模型

后端返回可识别的业务错误码，而不是只返回任意字符串：

- `VALIDATION_EMPTY_CONTENT`
- `TASK_NOT_FOUND`
- `DATABASE_ERROR`
- `DATABASE_MIGRATION_FAILED`
- `IMPORT_INVALID_FORMAT`
- `IMPORT_VERSION_UNSUPPORTED`
- `EXPORT_FAILED`
- `AUTOSTART_UNAVAILABLE`
- `WINDOW_OPERATION_FAILED`
- `PLATFORM_FEATURE_UNAVAILABLE`

前端根据错误码显示友好信息；日志保留错误上下文，但不得包含任务正文或备注。

## 11. 数据库设计

### 11.1 数据库位置

由 Rust 根据运行模式决定：

1. **便携模式：** 当可执行文件附近存在 `portable.flag` 且对应目录可写时，数据保存在应用目录下的 `data/`。
2. **常规模式：** 使用 Tauri `app_data_dir` / 操作系统用户数据目录。
3. 如果便携目录只读（例如只读挂载的 AppImage），自动回退至用户数据目录，并在日志中记录路径模式；不要让程序因无法写入程序目录而无法启动。

数据路径不得由前端传入。

### 11.2 SQLite 配置

- 数据库文件名建议：`desktop_micro_notes.sqlite3`。
- 开启 `foreign_keys = ON`。
- 可开启 WAL；设置合理 `busy_timeout`。
- migration 使用事务，失败则回滚。
- 数据库连接由 Rust AppState 管理。
- 数据库读写不能阻塞 UI 主线程。

### 11.3 表结构

建议初始 Schema：

```sql
CREATE TABLE IF NOT EXISTS tasks (
    id              TEXT PRIMARY KEY NOT NULL,
    content_md      TEXT NOT NULL,
    note_md         TEXT NOT NULL DEFAULT '',
    is_completed    INTEGER NOT NULL DEFAULT 0 CHECK (is_completed IN (0, 1)),
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL,
    completed_at    TEXT NULL,
    sort_order      INTEGER NOT NULL DEFAULT 0,
    deleted_at      TEXT NULL
);

CREATE INDEX IF NOT EXISTS idx_tasks_active
ON tasks (deleted_at, is_completed, sort_order, created_at);

CREATE TABLE IF NOT EXISTS app_settings (
    key             TEXT PRIMARY KEY NOT NULL,
    value_json      TEXT NOT NULL,
    updated_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_state (
    key             TEXT PRIMARY KEY NOT NULL,
    value_text      TEXT NOT NULL,
    updated_at      TEXT NOT NULL
);
```

`app_state` 至少保存 `composer_draft`。窗口状态可以保存在 `app_settings`，但需要将屏幕坐标与尺寸单位处理清楚。

### 11.4 Task 领域模型

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | UUID 字符串 | 主键 |
| `content_md` | TEXT | 任务正文 Markdown |
| `note_md` | TEXT | 该任务独立备注 Markdown，默认空字符串 |
| `is_completed` | BOOLEAN/INTEGER | 是否完成 |
| `created_at` | ISO-8601 UTC | 创建时间 |
| `updated_at` | ISO-8601 UTC | 最近更新时间 |
| `completed_at` | ISO-8601 UTC / NULL | 完成时间 |
| `sort_order` | INTEGER | 显示顺序，默认新任务排前 |
| `deleted_at` | ISO-8601 UTC / NULL | 软删除时间 |

MVP 不需要拆分单独的 notes 表，因为一条任务只有一个备注字段。若未来支持多个备注、附件或评论，再迁移为独立关联表。

### 11.5 排序规则

- 未完成任务在上方，已完成任务在下方。
- 未完成任务默认按 `created_at DESC` 展示，新任务在最上方。
- 已完成任务默认按 `completed_at DESC` 展示。
- `sort_order` 作为未来手动排序的预留字段；MVP 不实现拖拽排序。
- 软删除记录不出现在正常任务列表。

### 11.6 时间规则

- 数据库存储 UTC ISO-8601 字符串。
- UI 按系统本地时区格式化。
- 不用本地化字符串作为数据库排序字段。

## 12. 窗口管理、托盘和平台适配

这是整个项目最需要认真验证的跨平台部分。

### 12.1 基本窗口行为

- `main` 为唯一主窗口。
- 启动后显示主窗口并聚焦（后续可在设置中增加“开机启动时仅驻留托盘”）。
- 默认置顶。
- 关闭请求拦截为隐藏。
- 托盘“显示”操作恢复窗口、置顶并聚焦。
- 重复启动时由 Single Instance 插件向现有实例发出唤醒动作。
- 退出流程先 flush 草稿和编辑内容，再关闭数据库并退出进程。

### 12.2 初始右下角定位

目标是在主显示器右下角、任务栏/桌面面板上方显示窗口。

**Windows：**

- 应使用显示器工作区（work area）而不是完整屏幕尺寸计算初始位置。
- 可以通过 Windows 原生工作区 API 获取任务栏扣除后的可用矩形。
- 根据窗口尺寸和边距计算右下角位置。
- 多显示器下优先使用上次所在显示器；无有效记录时使用主显示器。

**Linux X11：**

- 可以根据当前显示器几何信息和 EWMH `_NET_WORKAREA` 尝试计算桌面可用区域。
- 必须进行实际 GNOME/KDE 测试，因为面板位置、自动隐藏和多显示器行为可能不同。

**Linux Wayland：**

- 不能承诺由应用强制指定任意全局窗口坐标。
- 标准 Wayland `xdg-shell` 的顶层窗口位置主要由 compositor 管理；应用请求的窗口几何不等同于任意桌面绝对坐标。
- 应用可以设置尺寸、置顶请求（若 compositor 支持）和保存用户偏好，但初始位置、拖动后位置记忆可能受 compositor 限制。
- 默认先让 compositor 决定窗口位置；在 compositor 允许的位置能力下再尝试恢复位置。
- UI 不得误报“已成功停靠到任务栏上方”。设置页可说明“当前桌面环境不允许应用精确控制窗口位置”。

这是一项平台能力差异，不应以不断重试 `setPosition` 的方式处理。

### 12.3 置顶

Tauri 的 `setAlwaysOnTop` 可作为跨平台接口，但窗口管理器可能对置顶行为施加限制。必须在 Windows、X11、Wayland 实测，并将失败记录为平台限制或能力不可用。

### 12.4 系统托盘

菜单项：

- 显示便签
- 隐藏便签
- 新建任务
- 设置（可选，MVP 可通过主窗口打开）
- 退出

行为要求：

- 托盘图标使用统一应用图标。
- 单击/双击行为在不同系统上有差异，提供菜单作为稳定入口。
- Linux 如果系统没有可用的 StatusNotifier/AppIndicator 环境，应提供明确的降级行为。
- 退出前保存状态。

### 12.5 开机自启动

- 默认关闭，由用户主动开启。
- 使用 Tauri 官方 `tauri-plugin-autostart` 或经验证的等价实现。
- Windows 仅写入当前用户级启动配置；不请求管理员权限。
- Linux 使用当前用户级 XDG Autostart 机制。
- 关闭自启动时删除应用自己创建的启动项，不触碰其他项目。
- 自启动启动参数应避免重复创建实例，例如传入 `--background` 或类似标记；实际是否隐藏启动由产品设置决定。
- 若便携程序路径发生变化，检测启动项路径失效，并在设置中提示重新注册。

### 12.6 单实例

使用 Tauri Single Instance 插件或经验证的等价机制：

- 第二次启动不能创建第二个窗口或第二份数据库写连接。
- 第二次启动应唤醒已有主窗口。
- 插件应尽可能在其他插件之前注册，遵循当前官方文档建议。

### 12.7 窗口状态记忆

保存：

- 窗口宽度和高度；
- 上次显示器标识（如能稳定获得）；
- 上次位置（平台允许时）；
- 用户置顶偏好（MVP 默认为开）。

恢复时必须检查坐标是否仍落在有效显示区域。显示器被拔除后，要回退到主显示器可见范围，避免窗口不可见。

## 13. 便携与发布策略

### 13.1 绿色定义

本项目的“绿色”不等于完全不写任何文件，而是：

- 不强制安装；
- 不需要管理员权限；
- 不安装后台服务；
- 不写系统级配置；
- 不强制注册文件关联；
- 只有用户主动开启自启动时才写入用户级启动配置；
- 用户可以通过删除便携目录和对应数据目录移除应用（常规模式数据目录需在设置中明确显示）。

### 13.2 Windows 发行

建议提供：

1. ZIP 便携包：可执行文件、必要资源、`portable.flag`、空 `data/` 目录和 README；
2. 可选 NSIS 安装包：安装器仅用于方便创建快捷方式，数据仍保存在用户数据目录；不要求管理员权限。

Windows Tauri 应用依赖 WebView2 Runtime。现代 Windows 10/11 通常已经具备，但发布说明仍需明确运行时要求和缺失时的安装指引。

### 13.3 Linux 发行

建议提供：

- AppImage：适合无需传统安装的分发；
- `.deb`：适合 Debian/Ubuntu 系；
- RPM 可以在项目稳定后增加。

AppImage 并不意味着所有 Linux 发行版都可以无条件运行。WebKitGTK、glibc 和系统集成存在基线要求。应选择明确的构建基线，并在发布说明中列出依赖和验证环境。

### 13.4 版本发布

- 使用语义化版本，例如 `0.1.0`。
- GitHub Release 附带 Windows ZIP、Windows 安装包、Linux AppImage、DEB、变更说明和 SHA-256 校验值。
- 版本号由 `tauri.conf.json` 和 package manifest 一致管理。

---

# 第三部分：详细功能设计

## 14. 首次启动与应用初始化

启动流程：

1. Tauri 启动并初始化 Single Instance、Autostart、日志和托盘。
2. Rust 解析运行模式和数据目录。
3. 创建数据目录（若不存在）。
4. 打开 SQLite。
5. 执行数据库 migration。
6. 加载设置和窗口状态。
7. 加载当前任务及左侧草稿。
8. 创建或显示主窗口。
9. 应用置顶和窗口恢复策略。
10. 前端初始化完成后展示内容。

失败处理：

- 数据目录不可写：尝试回退用户数据目录；
- 数据库损坏：保留原文件，提供备份/恢复提示，不自动覆盖；
- migration 失败：停止对数据库写入，提示用户并记录诊断日志；
- 托盘初始化失败：不能默认隐藏窗口后失去显示入口，应退化为普通窗口关闭即退出或显示说明。

## 15. 任务创建流程

```mermaid
sequenceDiagram
    participant U as User
    participant R as React UI
    participant C as Tauri Command
    participant S as TaskService
    participant D as SQLite

    U->>R: 输入或粘贴 Markdown
    U->>R: Ctrl+Enter / 点击添加
    R->>R: 检查非空并保持正文原文
    R->>C: create_task(contentMarkdown)
    C->>S: validate + create
    S->>D: INSERT task
    D-->>S: committed row
    S-->>C: TaskDto
    C-->>R: TaskDto
    R->>R: 插入列表顶部并清空输入
```

要求：只有数据库事务成功后才能清空输入框。若创建失败，保留正文和焦点。

## 16. 编辑任务流程

- 用户点击任务正文区域的编辑入口。
- 卡片切换为 Markdown 源码编辑状态。
- 自动保存；失焦时立即保存。
- 保存成功后显示 Markdown 预览。
- 保存失败保留编辑状态和文本，显示未保存提示。

不需要多窗口编辑、协同编辑或冲突合并，因为应用是单实例单用户工具。

## 17. 备注编辑流程

- 点击“添加备注”或现有备注区域。
- 展开备注编辑区。
- 备注与任务正文使用相同的 Markdown 语法和保存机制。
- 备注内容只写入当前任务的 `note_md`。
- 备注自动保存，关闭窗口前 flush。

## 18. 设置设计

MVP 设置建议：

| 设置项 | 默认值 | 说明 |
|---|---|---|
| 主题 | System | 跟随系统，也可选 Light/Dark |
| 窗口置顶 | 开 | 默认保持在普通窗口上方 |
| 开机自启动 | 关 | 用户主动启用 |
| 启动时显示窗口 | 开 | 自启动时默认显示便签；后续可改为仅托盘启动 |
| 关闭按钮行为 | 隐藏到托盘 | 托盘可用时 |
| 便携模式 | 自动检测 | `portable.flag` + 目录可写 |

不在 MVP 设置中增加透明度、复杂快捷键配置、字体设置、窗口吸附边缘等非必要选项。

## 19. 数据备份与恢复

### 19.1 导出格式

JSON 包含：

```json
{
  "schemaVersion": 1,
  "app": "DesktopMicroNotes",
  "appVersion": "0.1.0",
  "exportedAt": "2026-12-14T00:00:00Z",
  "tasks": [
    {
      "id": "uuid",
      "contentMarkdown": "# Example task",
      "noteMarkdown": "Additional note",
      "completed": false,
      "createdAt": "2026-12-14T00:00:00Z",
      "updatedAt": "2026-12-14T00:00:00Z",
      "completedAt": null
    }
  ]
}
```

### 19.2 导入规则

- 导入前验证 JSON 格式、schemaVersion 和字段类型。
- 默认采用“合并导入”，相同 ID 根据更新时间处理；如果冲突逻辑过于复杂，MVP 可以先提供“全部替换”并显示清楚的覆盖警告。
- 不得不经确认直接覆盖当前数据库。
- 导入失败必须回滚，不留下半导入状态。
- 导出和导入操作由 Rust 端完成文件访问，前端只选择文件并展示结果。

---

# 第四部分：实现计划与 Codex 任务拆分

## 20. 推荐仓库目录

```text
desktop-micro-notes/
├── README.md
├── LICENSE
├── CHANGELOG.md
├── CONTRIBUTING.md
├── docs/
│   ├── requirements.md
│   ├── architecture.md
│   ├── implementation-notes.md
│   └── testing.md
├── scripts/
│   ├── dev.ps1
│   ├── dev.sh
│   ├── build.ps1
│   └── build.sh
├── src/
│   ├── app/
│   │   ├── App.tsx
│   │   └── providers.tsx
│   ├── components/
│   │   ├── window/
│   │   ├── composer/
│   │   ├── tasks/
│   │   ├── markdown/
│   │   ├── settings/
│   │   └── common/
│   ├── features/
│   │   ├── tasks/
│   │   ├── settings/
│   │   └── backup/
│   ├── hooks/
│   ├── lib/
│   │   ├── tauri.ts
│   │   ├── validation.ts
│   │   └── markdown.tsx
│   ├── styles/
│   │   ├── tokens.css
│   │   ├── themes.css
│   │   └── global.css
│   ├── types/
│   └── main.tsx
├── src-tauri/
│   ├── Cargo.toml
│   ├── Cargo.lock
│   ├── tauri.conf.json
│   ├── capabilities/
│   │   └── default.json
│   ├── icons/
│   ├── migrations/
│   └── src/
│       ├── main.rs
│       ├── lib.rs
│       ├── app_state.rs
│       ├── commands/
│       ├── domain/
│       ├── services/
│       ├── persistence/
│       └── platform/
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json
└── vite.config.ts
```

这是一种建议结构。不要为了完全匹配目录而产生空模块；模块应随着实际功能建立。

## 21. 开发里程碑

### M0：工程骨架和构建验证

任务：

- 初始化 Tauri 2 + React + TypeScript + Vite。
- 配置 ESLint、Prettier、Rustfmt、Clippy。
- 配置应用 ID、窗口名称、图标和基本 capabilities。
- 建立 Windows/Linux 开发说明。
- 添加 PowerShell 和 Bash 开发/构建脚本。
- 完成 Windows 和 Linux 最小构建。

验收：

- `pnpm install` 成功；
- `pnpm tauri dev` 能启动桌面窗口；
- `pnpm build` 成功；
- Rust `cargo check` 成功；
- 不存在不必要的危险 Tauri 权限。

### M1：主窗口和系统集成

任务：

- 主窗口尺寸和最小尺寸；
- 窗口拖动、调整大小、置顶；
- 首次右下角定位和位置记忆；
- 托盘菜单；
- 关闭隐藏、托盘唤醒、明确退出；
- 单实例；
- Windows/Linux 平台行为日志。

验收：

- 关闭窗口后应用仍可从托盘恢复；
- 选择退出后进程确实退出；
- 第二次运行不会启动第二份实例；
- Windows 右下角定位尽可能避开任务栏；
- Wayland 无法定位时降级，不出现无限重试或错误提示。

### M2：SQLite 与任务基础功能

任务：

- 数据目录和便携模式检测；
- SQLite 初始化和 migration；
- Task DTO、Repository、Service、Commands；
- 初始化加载任务；
- 创建、完成、取消完成、软删除、恢复任务；
- 单元测试。

验收：

- 任务重启后仍存在；
- 空内容不能创建；
- 新任务显示在顶部；
- 数据库写入失败时前端不伪造成功状态；
- migration 可重复启动且不会重复破坏数据。

### M3：Markdown 输入、任务显示和备注

任务：

- CodeMirror Markdown 编辑器；
- Ctrl+Enter 和按钮提交；
- 多行粘贴保持为一个任务；
- Markdown 渲染；
- 任务正文编辑；
- 备注展开、编辑和自动保存；
- 草稿自动保存；
- 已完成任务折叠分组。

验收：

- Markdown 语法正确渲染；
- 原始 HTML 不执行；
- 正文和备注重启后完整保留；
- 保存失败保留编辑文本；
- 创建失败时不清空 composer；
- 一个任务的备注不会写入其他任务。

### M4：设置、开机启动和备份

任务：

- 主题设置；
- 开机自启动启用/禁用；
- 启动行为；
- JSON 导出/导入；
- 便携模式状态展示；
- 数据目录信息和备份说明。

验收：

- 自启动默认关闭；
- 启用后只影响当前用户；
- 关闭后移除应用自己的启动项；
- JSON 导出可重新导入；
- 不经用户确认不能覆盖数据。

### M5：UI 打磨、跨平台测试与发布

任务：

- 完成浅色/深色主题；
- 打磨间距、字体、图标、阴影、空状态和错误状态；
- 键盘可访问性；
- Windows 和 Linux 多环境验收；
- 包体和资源占用测量；
- CI 构建工作流；
- MIT License、README、发布说明。

验收：

- Windows 10/11 正常运行；
- Linux GNOME / KDE 至少各完成一个实际桌面环境验证；
- X11/Wayland 差异有测试记录；
- ZIP 便携包和 Linux 发行包可以启动；
- 首次使用者按 README 能完成运行和数据备份。

## 22. 测试计划

### 22.1 Rust 单元测试

重点测试：

- 创建任务时空白校验；
- 完成/取消完成时间戳变化；
- 软删除和恢复；
- 排序规则；
- migration；
- JSON 导入验证；
- 便携数据目录检测；
- 自启动状态适配（可用 mock 或平台条件测试）。

### 22.2 前端单元测试

重点测试：

- composer 空内容不能提交；
- Ctrl+Enter 正常提交；
- 多行文本按一条任务提交；
- create 失败时保留文本；
- 完成状态 UI 更新和失败回滚；
- 备注内容绑定正确 task ID；
- Markdown 渲染和危险 HTML 不执行；
- 自动保存防抖与 flush 行为。

### 22.3 桌面端手动测试矩阵

| 平台 | 桌面环境 | 必测内容 |
|---|---|---|
| Windows 10 | 原生桌面 | 窗口、任务栏、托盘、自启动、DPI |
| Windows 11 | 原生桌面 | 窗口圆角/阴影、托盘、置顶、多显示器 |
| Ubuntu | GNOME + Wayland | 启动、托盘/应用指示器、位置降级、置顶 |
| Ubuntu | GNOME + X11（如可用） | 右下角定位、拖动、位置记忆 |
| KDE Plasma | X11 | 位置、托盘、置顶、拖动 |
| KDE Plasma | Wayland | compositor 定位限制、窗口状态、托盘 |

### 22.4 核心验收用例

| ID | 操作 | 预期结果 |
|---|---|---|
| AT-001 | 首次启动 | 显示单个小尺寸便签窗口 |
| AT-002 | 拖动窗口 | 窗口可以移动，不误触内部控件 |
| AT-003 | 调整窗口大小 | 两栏合理重排，内容区可滚动 |
| AT-004 | 输入普通文本并提交 | 右侧新增一个未完成任务 |
| AT-005 | 粘贴多行 Markdown 并提交 | 只新增一条任务，换行保留 |
| AT-006 | 提交空白内容 | 不创建任务，显示轻提示 |
| AT-007 | 勾选任务 | 任务进入已完成分组 |
| AT-008 | 取消勾选 | 任务回到未完成分组 |
| AT-009 | 展开备注并输入 | 备注绑定当前任务并自动保存 |
| AT-010 | 编辑任务正文 | 内容更新且重启后保留 |
| AT-011 | 关闭窗口 | 隐藏到托盘，不退出进程 |
| AT-012 | 托盘显示 | 恢复、置顶并聚焦主窗口 |
| AT-013 | 托盘退出 | 保存后正常退出 |
| AT-014 | 二次启动 | 唤醒现有实例，不创建第二个实例 |
| AT-015 | 开启自启动 | 当前用户登录后能启动应用 |
| AT-016 | 关闭自启动 | 应用自己的启动项被撤销 |
| AT-017 | 导出 JSON | 文件包含有效 schema 和任务数据 |
| AT-018 | 导入 JSON | 完成验证后按规则导入 |
| AT-019 | 重启应用 | 任务、备注、草稿恢复 |
| AT-020 | 拔除曾用显示器 | 窗口回退到可见显示区域（平台允许时） |
| AT-021 | Linux Wayland | 无法控制全局位置时优雅降级，不报虚假成功 |

---

# 第五部分：构建、交付和维护

## 23. 开发环境

### 23.1 通用

- Git
- Node.js 当前 LTS
- pnpm
- Rust stable + Cargo
- Tauri CLI 2.x

### 23.2 Windows

需要 Microsoft C++ Build Tools（Desktop development with C++）和 WebView2 Runtime/SDK。开发机与用户运行机的 WebView2 环境应分别确认。

### 23.3 Linux

Tauri 2 Linux 开发需要 WebKitGTK 4.1 及对应 GTK、AppIndicator、OpenSSL、构建工具等系统依赖。以 Debian/Ubuntu 为例，应根据当前官方 Tauri prerequisites 安装对应 `libwebkit2gtk-4.1-dev` 等依赖。不同发行版包名可能不同，README 应给出已验证的发行版命令，而不是宣称所有 Linux 发行版完全一致。

## 24. 脚本要求

同时提供 PowerShell 和 Bash：

- `scripts/dev.ps1` / `scripts/dev.sh`
- `scripts/build.ps1` / `scripts/build.sh`

脚本应：

- 检查 Node、pnpm、Rust 和 Tauri CLI；
- 输出缺失工具的可操作提示；
- 失败时返回非零退出码；
- 不静默吞掉错误；
- 不执行管理员权限命令；
- 保持命令参数一致。

建议 package scripts：

```json
{
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "tauri": "tauri",
    "test": "vitest run",
    "test:watch": "vitest"
  }
}
```

具体命令应根据实际配置调整，不要为了示例而牺牲可运行性。

## 25. CI

GitHub Actions 至少包括：

- 前端 lint / typecheck / test / build；
- Rust fmt check / clippy / test；
- Windows 构建 job；
- Ubuntu 构建 job；
- Release tag 触发打包任务。

CI 必须使用 lockfile 安装依赖。Linux runner 应安装 Tauri 官方要求的系统依赖。跨平台构建失败必须能够从日志中定位，不得只上传未经验证的构建产物。

## 26. 质量门槛

每个 PR 或开发阶段结束前至少执行：

```bash
pnpm build
pnpm test
cd src-tauri && cargo fmt --all -- --check
cd src-tauri && cargo clippy --all-targets --all-features -- -D warnings
cd src-tauri && cargo test
```

如果某项命令暂时未配置，应在 README 和 CI 中明确说明，而不是假装通过。

## 27. 日志与诊断

- 默认使用滚动日志，保留合理数量和大小。
- 记录应用启动、数据库初始化、migration、托盘初始化、自启动操作结果、窗口定位能力和异常。
- 不记录用户输入的任务正文或备注。
- 设置页可以提供“打开日志目录”。
- 日志记录应避免每次按键、每次渲染或每次窗口像素移动都产生大量内容。

---

# 第六部分：风险、决策和后续演进

## 28. 主要技术风险

### R1：Wayland 窗口绝对定位限制

**风险：** 用户要求默认位于屏幕右下角任务栏上方，但 Wayland compositor 通常负责顶层窗口布局，应用不一定能设置任意全局位置。

**应对：** Windows 和 X11 尽力精准定位；Wayland 使用 compositor 默认位置或其允许的扩展能力。对无法精确定位的环境明确降级，不影响核心任务功能。

### R2：Linux 托盘可用性差异

**风险：** 不同桌面环境使用不同的 StatusNotifier/AppIndicator 实现；某些桌面环境默认不显示传统托盘图标。

**应对：** 真实桌面测试；托盘初始化失败时采用安全降级，不能把窗口隐藏后让用户无法恢复。

### R3：WebView 渲染差异

**风险：** Windows WebView2 和 Linux WebKitGTK 的字体、滚动、输入法、编辑器行为可能不同。

**应对：** 不依赖未经验证的浏览器特性；在 Windows 和 Linux 真实环境验证 CodeMirror、Markdown、IME、快捷键和剪贴板。

### R4：绿色模式与自启动存在取舍

**风险：** 开机自启动必然需要当前用户级系统配置，不可能同时做到“自启动”又“完全不写系统配置”。

**应对：** 自启动默认关闭；由用户主动启用，并提供关闭/撤销入口；不使用系统级服务。

### R5：数据丢失与自动保存竞态

**风险：** 连续编辑、窗口关闭和数据库写入可能发生竞争。

**应对：** 防抖保存、失焦 flush、退出 flush、dirty 状态、事务写入及失败提示；测试快速输入后立即退出的场景。

## 29. 关键设计决策记录

| 决策 | 结论 | 原因 |
|---|---|---|
| UI 技术 | Tauri 2 + React + TypeScript | 现代 UI 和跨平台桌面能力的折中 |
| 系统层 | Rust | 窗口、托盘、自启动和数据操作 |
| 存储 | SQLite | 简单、可迁移、离线、事务可靠 |
| 前端数据库访问 | 禁止直接访问 SQL | 收窄 IPC、安全和维护边界 |
| Markdown 编辑 | CodeMirror 6 | 源码编辑，避免复杂 WYSIWYG |
| Markdown 渲染 | react-markdown + remark-gfm | 功能足够、避免原始 HTML 执行 |
| 创建任务方式 | 显式提交 | 避免每次键入创建任务 |
| 多行粘贴 | 默认一段生成一个任务 | 保留原文和用户意图 |
| 备注结构 | 每个任务一个 `note_md` | MVP 简单且清晰 |
| 任务顺序 | 新任务在最上方 | 减少管理操作 |
| 删除 | 软删除 + 撤销 | 降低误删风险 |
| 联网 | 不联网 | 保持本地优先和隐私 |
| 自动启动 | 默认关闭、用户主动启用 | 兼顾绿色便携和用户选择 |
| Wayland 定位 | 明确 best-effort | 尊重 compositor 平台限制 |
| 项目许可证 | MIT | 便于开源使用和贡献 |

## 30. 后续可能的扩展（不属于 MVP）

只有在 MVP 稳定且实际用户确实需要时，才评估：

- 全局快捷键呼出/隐藏；
- 明确的多行拆分任务操作；
- 任务拖拽排序；
- 任务搜索；
- Markdown 文件夹导出；
- 多便签窗口；
- 任务提醒；
- 更完整的 Linux 桌面环境适配；
- 多语言界面；
- 可选加密备份。

未来功能必须继续遵守“小而快、离线优先、低干扰”的产品定位。

---

# 第七部分：交给 Codex 的首轮开发提示

可以将以下内容作为 Codex 的首条任务说明，并附上本文件：

```text
请先完整阅读《DesktopMicroNotes — 设计与实现交接文档》。

现在开始 M0：工程骨架和构建验证，不要一次性实现全部产品功能。

要求：
1. 使用 Tauri 2 + Rust + React + TypeScript + Vite。
2. 建立清晰、克制的项目结构，遵循文档规定的前后端职责边界。
3. 同时考虑 Windows 和 Linux，开发脚本必须同时提供 PowerShell 和 Bash 版本。
4. 配置 ESLint、Prettier、Rustfmt、Clippy 和基础测试环境。
5. 创建最小可运行桌面窗口，并实现基础窗口尺寸、最小尺寸和应用图标配置。
6. 只开放必要的 Tauri capabilities，不要为了方便开放 Shell 或任意文件访问。
7. 提交 lockfile，使用当前兼容的 stable 工具链。
8. 完成后运行前端 build、Rust check/fmt/clippy/test，并报告每项结果。
9. 输出实际创建的目录结构、关键技术决策、已知问题和下一阶段建议。

M0 完成前不要提前扩展到云同步、复杂任务功能或额外产品特性。
```

---

# 附录 A：官方技术资料

以下链接用于 Codex 在实现时核对当前 API 和平台要求。Tauri 插件、Rust 工具链和 Linux 发行版依赖会变化，实际实现时以当前官方文档为准。

1. [Tauri 2 — Prerequisites](https://v2.tauri.app/start/prerequisites/)：Windows、Linux 开发依赖和 WebView 要求。
2. [Tauri 2 — System Tray](https://v2.tauri.app/learn/system-tray/)：系统托盘图标和菜单。
3. [Tauri 2 — Autostart Plugin](https://v2.tauri.app/plugin/autostart/)：开机自启动。
4. [Tauri 2 — Single Instance Plugin](https://tauri.app/plugin/single-instance/)：单实例运行。
5. [Tauri 2 — Window State Plugin](https://v2.tauri.app/plugin/window-state/)：窗口大小和位置状态保存（如采用）。
6. [Tauri 2 — Positioner Plugin](https://v2.tauri.app/plugin/positioner/)：常见窗口位置定位。
7. [Tauri 2 — SQL Plugin](https://v2.tauri.app/plugin/sql/)：SQL 插件资料；本设计优先采用 Rust Repository 封装，不直接暴露 SQL 给前端。
8. [Tauri 2 — Capabilities](https://v2.tauri.app/security/capabilities/)：前端 WebView 权限边界。
9. [Tauri 2 — AppImage](https://v2.tauri.app/distribute/appimage/)：Linux AppImage 发行和兼容性说明。
10. [Wayland xdg-shell protocol](https://wayland.app/protocols/xdg-shell)：Wayland 顶层窗口和 compositor 管理机制。
11. [CodeMirror Markdown Language](https://codemirror.net/6/docs/ref/#lang-markdown)：CodeMirror 6 Markdown 支持。
12. [React Markdown](https://github.com/remarkjs/react-markdown)：Markdown React 渲染。
13. [remark-gfm](https://github.com/remarkjs/remark-gfm)：GitHub Flavored Markdown 支持。

---

# 附录 B：项目完成定义（Definition of Done）

只有同时满足以下条件，才可以认为 MVP 完成：

- [ ] Windows 10/11 可以运行；
- [ ] Linux 至少在 GNOME 和 KDE 的实际环境中完成运行验证；
- [ ] Tauri 桌面窗口可以拖动、调整尺寸和置顶；
- [ ] 托盘显示/隐藏/退出流程可靠；
- [ ] 重复启动只存在一个应用实例；
- [ ] 左侧 Markdown 输入支持普通输入和粘贴；
- [ ] 一次提交创建一个独立任务；
- [ ] 多行粘贴默认仍然只创建一个任务；
- [ ] 任务可勾选完成、取消完成、编辑和删除；
- [ ] 每个任务有独立备注，支持 Markdown；
- [ ] 任务正文、备注和未提交草稿重启后保留；
- [ ] SQLite migration 和备份导入导出可用；
- [ ] 开机自启动默认关闭且可撤销；
- [ ] 便携模式和常规数据目录行为清楚；
- [ ] Wayland 位置限制有真实测试记录和明确降级；
- [ ] 自动化测试、构建脚本和 README 完整；
- [ ] 项目采用 MIT 许可证，第三方依赖许可证已检查；
- [ ] 不包含登录、遥测、广告、强制联网或未要求的复杂功能。

**产品最终判断标准：** 用户无需理解复杂的任务管理概念，只需打开桌面便签、输入一段内容、提交、勾选完成，并在必要时补充备注，就能完成整个核心工作流。
