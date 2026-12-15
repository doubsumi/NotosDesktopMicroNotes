# 南风备忘录 Agent 接入设计

## 协议与进程

使用 Model Context Protocol（MCP）提供备忘录工具。Agent 客户端通过 `stdio` 启动独立的 `notos-mcp` 进程，每行传递一条 UTF-8 JSON-RPC 2.0 消息。服务协商 `2025-11-25` 和 `2025-06-18`，提供 `initialize`、`notifications/initialized`、`ping`、`tools/list` 和 `tools/call`。标准输出专用于协议消息，客户端关闭输入后进程退出。服务由客户端显式启用，无需启动桌面程序或监听网络端口。 [MCP 生命周期](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle) · [传输](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) · [工具](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)

客户端以当前用户权限访问该用户的应用数据。默认使用桌面应用所在的 SQLite 数据库，也可以通过绝对路径参数 `--data-dir` 指定存放数据库的目录。在 Windows 和 Linux 上，MCP 提交备忘录修改后会向使用同一数据目录的桌面应用发出本地通知，任务列表随即刷新。第三方工具直接修改 SQLite 时，桌面应用会在主窗口重新获得焦点后读取最新数据。已打开的详情可以重新打开查看最新内容。客户端可依照工具注解对写入和删除请求进行确认。Agent 应把读取到的 Markdown 和备注当作数据处理。

## 工具与数据

| 工具           | 参数与行为                                                                                                                                                                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `notes_list`   | 可选 `query`、`category`、`limit`、`cursor`。`query` 对标题、正文或备注做字面子串匹配，英文 ASCII 字母忽略大小写。按稳定的 ID 顺序分页，默认 20 条，最多 100 条。返回 `items` 和 `nextCursor`，末页的 `nextCursor` 为 `null`。                                                                                     |
| `notes_get`    | 必填 `id`，可选 `includeImages`，默认 `false`。返回正文、备注及图片元数据，启用 `includeImages` 时附带 Base64。                                                                                                                                                                                                    |
| `notes_create` | 必填 `title`，可选 `contentMarkdown`、`noteMarkdown`、`category`、`parentId`、`images`。新建顶层任务默认归为 `other`，子任务继承父任务的分类。返回详情和新 ID。                                                                                                                                                    |
| `notes_update` | 必填 `id`，至少提供 `title`、`contentMarkdown`、`noteMarkdown`、`images`、`completed` 中的一项。返回更新后的详情。可选 `ifUpdatedAt` 用于避免覆盖读取后发生的修改。`completed` 为 `true` 时标记完成，普通任务写入完成状态，日常任务记录今天的打卡；为 `false` 时重新打开，日常任务只清除今天的完成记录，历史保留。 |
| `notes_delete` | 必填 `id`，可选 `ifUpdatedAt`。复用桌面端的移除操作，软删除目标及其子任务，保留日常任务完成历史。返回 `id` 和 `deleted: true`。                                                                                                                                                                                    |

`daily` 对应日常任务，`other` 对应其他任务。列表包含已完成但未移除的任务；列表和详情的 `completed` 对普通任务表示完成状态，对日常任务表示今天是否已打卡。日常任务的按日重置、重排及调度仍由桌面端管理。软删除后的记录从 Agent 列表和详情中隐藏。

每条摘要包含 `id`、`title`、`category`、`parentId`、`completed`、`hasContent` 和 `updatedAt`。详情另外包含 `contentMarkdown`、`noteMarkdown` 和 `images`。标题为 1–120 个字符，正文及备注各限 64 KiB UTF-8。更新时省略的字段保留旧值，空正文或备注表示清空。图片在正文中使用 `![说明](attachment:1)` 引用。`images` 提供时整组替换，空数组清除图片，省略时保留已有图片。图片输入含 `id`、`mimeType`、`dataBase64`，支持 PNG、JPEG、GIF 和 WebP，单张限 5 MiB，每条限 8 张、合计限 15 MiB。

工具正常结果通过 `structuredContent` 和等价的 JSON 文本返回。失败时使用 `isError: true` 并返回可供 Agent 处理的 `error`，例如 `invalid_arguments`、`task_not_found`、`invalid_images` 或 `edit_conflict`。内容编辑、图片替换和移除操作使用 SQLite 事务。

## 构建与注册

在项目根目录使用已配置的 Rust 和 Tauri 构建环境执行。

```powershell
cargo build --manifest-path src-tauri/Cargo.toml --release --bin notos-mcp
```

使用 Windows x64 验收包时，将压缩包内的 `notos-mcp.exe` 和 `WebView2Loader.dll` 解压到同一个目录，再注册该目录下的可执行文件。从源码构建时可直接使用构建目录中的可执行文件。

在支持本地 MCP 的客户端中填写可执行文件的绝对路径。例如，使用 `mcpServers` 配置格式的客户端可填写以下内容。

```json
{
  "mcpServers": {
    "notos": {
      "command": "E:\\Projects\\NotosDesktopMicroNotes\\src-tauri\\target\\release\\notos-mcp.exe",
      "args": []
    }
  }
}
```

在 Codex 中也可以使用 `codex mcp add notos -- <notos-mcp.exe 的绝对路径>`。为验收或开发创建独立数据时，让客户端追加参数 `--data-dir <测试目录的绝对路径>`。

## 在 TRAE 中使用

在 TRAE 中通过 MCP 配置接入，配置写在项目根目录的 `.trae/mcp.json`，或在 AI 面板的 MCP 设置里新增同名服务。两种方式使用相同的 `mcpServers` 结构。

```json
{
  "mcpServers": {
    "notos": {
      "command": "E:\\Projects\\NotosDesktopMicroNotes\\src-tauri\\target\\release\\notos-mcp.exe",
      "args": []
    }
  }
}
```

保存后重新加载 MCP 服务，`notos` 的五个工具即可在对话中调用。首次调用前确认路径指向真实可执行文件；使用 Windows 验收包时，`notos-mcp.exe` 需要与 `WebView2Loader.dll` 位于同一目录。需要与桌面应用隔离的数据时，在 `args` 中追加 `"--data-dir", "E:\\NotosDataTest"`。

可用的提问方式举例：

- 「列出今天还没完成的任务」——TRAE 调用 `notes_list`，再按 `completed` 过滤。
- 「把「写周报」标记为完成」——先 `notes_list` 定位 ID，再用 `notes_update` 传 `completed: true`。
- 「新建一个日常任务，提醒我每天背单词」——`notes_create` 传 `category: "daily"`。

桌面应用保持运行即可看到改动：MCP 写入后会触发本地通知，任务列表在约 1 秒内刷新。

## 其他 Agent 的通用调用方式

任何支持 MCP 的客户端都用同一份 `mcpServers` 配置，只改配置文件位置。常见位置如下。

| 客户端           | 配置位置                                       |
| ---------------- | ---------------------------------------------- |
| Claude Desktop   | `claude_desktop_config.json` 的 `mcpServers`   |
| Cursor           | `.cursor/mcp.json` 或全局 `~/.cursor/mcp.json` |
| Cline / Roo Code | MCP Servers 面板中的 JSON 配置                 |
| Continue         | `config.json` 的 `mcpServers`                  |
| Codex CLI        | `codex mcp add notos -- <可执行文件绝对路径>`  |

不支持 MCP 的 Agent 可以按协议直接驱动进程：以 `stdio` 启动 `notos-mcp`，每行写入一条 UTF-8 JSON-RPC 2.0 消息，每行读取一条响应。最小调用序列是 `initialize`、`notifications/initialized`、`tools/list`，之后用 `tools/call` 执行具体工具。

```json
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"my-agent","version":"1.0.0"}}}
{"jsonrpc":"2.0","method":"notifications/initialized"}
{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"notes_list","arguments":{"limit":20}}}
```

`initialize` 的 `protocolVersion` 也可填 `2025-06-18`。工具结果在 `result.structuredContent` 中，同时附带等价的 JSON 文本；失败时 `result.isError` 为 `true`，`result.structuredContent.error` 给出可处理的原因。写入前先读取可拿到 `updatedAt`，把它作为 `ifUpdatedAt` 传给 `notes_update` 或 `notes_delete`，可以避免覆盖期间的其他修改。关闭进程的输入流后服务退出，无需额外的 shutdown 消息。
