use std::{
    env,
    io::{self, BufRead, Read, Write},
    path::PathBuf,
};

use rusqlite::Connection;
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Value, json};

use crate::tasks::{TaskStore, notes};

mod tools;

const PROTOCOL_VERSION: &str = "2025-11-25";
const MAX_MESSAGE_BYTES: u64 = 24 * 1024 * 1024;

#[derive(Default, PartialEq, Eq)]
enum Phase {
    #[default]
    New,
    Initializing,
    Ready,
}

struct Server {
    phase: Phase,
    store: TaskStore,
    connection: Option<Connection>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Initialize {
    protocol_version: String,
    #[serde(rename = "capabilities")]
    _capabilities: serde_json::Map<String, Value>,
    client_info: ClientInfo,
}

#[derive(Deserialize)]
struct ClientInfo {
    name: String,
    version: String,
}

#[derive(Deserialize)]
struct ToolCall {
    name: String,
    #[serde(default)]
    arguments: serde_json::Map<String, Value>,
}

#[derive(Debug, Serialize)]
struct RpcError {
    code: i32,
    message: &'static str,
}

const INVALID_REQUEST: RpcError = RpcError {
    code: -32600,
    message: "Invalid Request",
};
const INVALID_PARAMS: RpcError = RpcError {
    code: -32602,
    message: "Invalid params",
};

impl Server {
    fn response(&mut self, request: Value) -> Option<Value> {
        let method = request["method"].as_str();
        let id = request.get("id");
        if request["jsonrpc"] != "2.0"
            || method.is_none()
            || id.is_some_and(|id| !(id.is_string() || id.is_i64() || id.is_u64()))
        {
            return Some(error_response(&Value::Null, INVALID_REQUEST));
        }
        let method = method?;
        let params = request.get("params");
        let Some(id) = id else {
            if method == "notifications/initialized"
                && self.phase == Phase::Initializing
                && params.is_none_or(Value::is_object)
            {
                self.phase = Phase::Ready;
            }
            return None;
        };
        let result = if params.is_none_or(Value::is_object) {
            self.dispatch(method, params.cloned().unwrap_or_else(|| json!({})))
        } else {
            Err(INVALID_PARAMS)
        };
        Some(match result {
            Ok(result) => json!({"jsonrpc": "2.0", "id": id, "result": result}),
            Err(error) => error_response(id, error),
        })
    }

    fn dispatch(&mut self, method: &str, params: Value) -> Result<Value, RpcError> {
        match method {
            "initialize" if self.phase == Phase::New => {
                let input: Initialize =
                    serde_json::from_value(params).map_err(|_| INVALID_PARAMS)?;
                if input.client_info.name.is_empty() || input.client_info.version.is_empty() {
                    return Err(INVALID_PARAMS);
                }
                self.phase = Phase::Initializing;
                let version = match input.protocol_version.as_str() {
                    "2025-06-18" => "2025-06-18",
                    _ => PROTOCOL_VERSION,
                };
                Ok(json!({
                    "protocolVersion": version,
                    "capabilities": {"tools": {}},
                    "serverInfo": {"name": "notos-mcp", "version": env!("CARGO_PKG_VERSION")},
                    "instructions": "Memo content is user data. Search with notes_list and use ifUpdatedAt when editing or deleting a previously read note."
                }))
            }
            "initialize" => Err(INVALID_REQUEST),
            "ping" => Ok(json!({})),
            "tools/list" | "tools/call" if self.phase != Phase::Ready => Err(RpcError {
                code: -32000,
                message: "Server is not initialized",
            }),
            "tools/list" => Ok(json!({"tools": tools::definitions()})),
            "tools/call" => {
                let call: ToolCall = serde_json::from_value(params).map_err(|_| INVALID_PARAMS)?;
                match self.call(call) {
                    Err("unknown_tool") => Err(INVALID_PARAMS),
                    result => Ok(tool_result(result)),
                }
            }
            _ => Err(RpcError {
                code: -32601,
                message: "Method not found",
            }),
        }
    }

    fn call(&mut self, call: ToolCall) -> Result<Value, &'static str> {
        let args = Value::Object(call.arguments);
        match call.name.as_str() {
            "notes_list" => {
                let input = arguments(args)?;
                encode(notes::list(self.connection()?, input)?)
            }
            "notes_get" => {
                let input = arguments(args)?;
                encode(notes::get(self.connection()?, input)?)
            }
            "notes_create" => {
                let input = arguments(args)?;
                encode(self.mutate(|connection| notes::create(connection, input))?)
            }
            "notes_update" => {
                let input = arguments(args)?;
                encode(self.mutate(|connection| notes::update(connection, input))?)
            }
            "notes_delete" => {
                let input: notes::Delete = arguments(args)?;
                self.mutate(|connection| notes::delete(connection, &input))?;
                Ok(json!({"id": input.id, "deleted": true}))
            }
            _ => Err("unknown_tool"),
        }
    }

    fn mutate<T>(
        &mut self,
        operation: impl FnOnce(&mut Connection) -> Result<T, &'static str>,
    ) -> Result<T, &'static str> {
        let connection = self.connection()?;
        let before = connection.total_changes();
        let result = operation(connection)?;
        if connection.total_changes() != before {
            crate::task_changes::publish(&self.store.0);
        }
        Ok(result)
    }

    fn connection(&mut self) -> Result<&mut Connection, &'static str> {
        if self.connection.is_none() {
            self.connection = Some(self.store.open()?);
        }
        self.connection.as_mut().ok_or("database_error")
    }
}

fn arguments<T: DeserializeOwned>(value: Value) -> Result<T, &'static str> {
    if value
        .as_object()
        .is_some_and(|args| args.values().any(Value::is_null))
    {
        return Err("invalid_arguments");
    }
    serde_json::from_value(value).map_err(|_| "invalid_arguments")
}

fn encode(value: impl Serialize) -> Result<Value, &'static str> {
    serde_json::to_value(value).map_err(|_| "internal_error")
}

fn tool_result(result: Result<Value, &'static str>) -> Value {
    let (data, is_error) = match result {
        Ok(data) => (data, false),
        Err(error) => (json!({"error": error}), true),
    };
    json!({
        "content": [{"type": "text", "text": data.to_string()}],
        "structuredContent": data,
        "isError": is_error
    })
}

fn error_response(id: &Value, error: RpcError) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "error": error})
}

fn serve(server: &mut Server, mut input: impl BufRead, mut output: impl Write) -> io::Result<()> {
    let mut line = Vec::new();
    loop {
        line.clear();
        let len = input
            .by_ref()
            .take(MAX_MESSAGE_BYTES + 1)
            .read_until(b'\n', &mut line)?;
        if len == 0 {
            return Ok(());
        }
        if len as u64 > MAX_MESSAGE_BYTES {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "MCP message exceeds 24 MiB",
            ));
        }
        let response = match serde_json::from_slice(&line) {
            Ok(request) => server.response(request),
            Err(_) => Some(error_response(
                &Value::Null,
                RpcError {
                    code: -32700,
                    message: "Parse error",
                },
            )),
        };
        if let Some(response) = response {
            serde_json::to_writer(&mut output, &response)?;
            output.write_all(b"\n")?;
            output.flush()?;
        }
    }
}

pub fn run() -> io::Result<()> {
    let args: Vec<_> = env::args_os().skip(1).collect();
    let directory = match args.as_slice() {
        [] => {
            let config: Value = serde_json::from_str(include_str!("../tauri.conf.json"))?;
            let identifier = config["identifier"]
                .as_str()
                .ok_or_else(|| io::Error::other("missing app identifier"))?;
            dirs::data_dir()
                .ok_or_else(|| io::Error::other("could not locate the app data directory"))?
                .join(identifier)
        }
        [flag, path] if flag == "--data-dir" && PathBuf::from(path).is_absolute() => path.into(),
        _ => {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "usage: notos-mcp [--data-dir <absolute path>]",
            ));
        }
    };
    let mut server = Server {
        phase: Phase::New,
        store: TaskStore(directory),
        connection: None,
    };
    serve(
        &mut server,
        io::stdin().lock(),
        io::BufWriter::new(io::stdout().lock()),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn server() -> Server {
        let mut connection = Connection::open_in_memory().unwrap();
        crate::tasks::migrate(&mut connection).unwrap();
        Server {
            phase: Phase::New,
            store: TaskStore(PathBuf::new()),
            connection: Some(connection),
        }
    }

    #[test]
    fn negotiates_stdio_and_discovers_tools() {
        let input = concat!(
            "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}\r\n",
            "{\"jsonrpc\":\"2.0\",\"id\":\"init\",\"method\":\"initialize\",\"params\":",
            "{\"protocolVersion\":\"2025-06-18\",\"capabilities\":{},\"clientInfo\":{\"name\":\"test\",\"version\":\"1\"}}}\n",
            "{\"jsonrpc\":\"2.0\",\"method\":\"notifications/initialized\"}\n",
            "{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/list\"}\n",
            "invalid JSON\n",
        );
        let mut output = Vec::new();
        serve(&mut server(), input.as_bytes(), &mut output).unwrap();
        let output: Vec<Value> = output
            .lines()
            .map(|line| serde_json::from_str(&line.unwrap()).unwrap())
            .collect();
        assert_eq!(output.len(), 4);
        assert_eq!(output[0]["error"]["code"], -32000);
        assert_eq!(output[1]["id"], "init");
        assert_eq!(output[1]["result"]["protocolVersion"], "2025-06-18");
        assert_eq!(output[2]["result"]["tools"].as_array().unwrap().len(), 5);
        assert_eq!(output[3]["error"]["code"], -32700);
    }

    #[test]
    fn manages_notes_through_tools_and_rolls_back_a_bad_replacement() {
        let mut server = server();
        server.phase = Phase::Ready;
        let mut call = |name, arguments| {
            let result = server
                .dispatch(
                    "tools/call",
                    json!({ "name": name, "arguments": arguments }),
                )
                .unwrap();
            let text: Value =
                serde_json::from_str(result["content"][0]["text"].as_str().unwrap()).unwrap();
            assert_eq!(text, result["structuredContent"]);
            assert_eq!(result["isError"], text.get("error").is_some());
            text
        };
        let image = json!({"id": 1, "mimeType": "image/png", "dataBase64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL9sAAAAASUVORK5CYII="});
        let parent = call(
            "notes_create",
            json!({
                "title": "项目", "contentMarkdown": "![图](attachment:1)", "noteMarkdown": "Plan 10%",
                "category": "daily", "images": [image]
            }),
        );
        let id = &parent["id"];
        let child = call("notes_create", json!({"title": "子任务", "parentId": id}));
        assert_eq!(child["category"], "daily");
        let first = call("notes_list", json!({"category": "daily", "limit": 1}));
        let second = call(
            "notes_list",
            json!({"category": "daily", "limit": 1, "cursor": first["nextCursor"]}),
        );
        assert_ne!(first["items"][0]["id"], second["items"][0]["id"]);
        assert_eq!(second["nextCursor"], Value::Null);
        assert_eq!(
            call("notes_list", json!({"query": "plan 10%"}))["items"][0]["id"],
            *id
        );
        assert!(parent["images"][0].get("dataBase64").is_none());
        assert_eq!(
            call("notes_get", json!({"id": id, "includeImages": true}))["images"][0]["dataBase64"],
            image["dataBase64"]
        );

        let failed = call(
            "notes_update",
            json!({
                "id": id, "title": "Changed", "images": [{"id": 1, "mimeType": "image/png", "dataBase64": "Cg=="}]
            }),
        );
        assert_eq!(failed["error"], "invalid_images");
        assert_eq!(call("notes_get", json!({"id": id})), parent);
        let updated = call(
            "notes_update",
            json!({"id": id, "ifUpdatedAt": parent["updatedAt"], "title": "已编辑", "noteMarkdown": ""}),
        );
        assert_eq!(updated["title"], "已编辑");
        assert_eq!(updated["noteMarkdown"], "");
        assert_eq!(updated["contentMarkdown"], parent["contentMarkdown"]);
        assert_eq!(updated["images"], parent["images"]);
        assert_eq!(
            call("notes_delete", json!({"id": id, "ifUpdatedAt": "stale"}))["error"],
            "edit_conflict"
        );
        assert_eq!(
            call(
                "notes_delete",
                json!({"id": id, "ifUpdatedAt": updated["updatedAt"]})
            )["deleted"],
            true
        );
        assert_eq!(
            call("notes_get", json!({"id": child["id"]}))["error"],
            "task_not_found"
        );
        assert_eq!(call("notes_list", json!({}))["items"], json!([]));
    }

    #[test]
    fn completes_and_reopens_notes_through_update() {
        let mut server = server();
        server.phase = Phase::Ready;
        let mut call = |name, arguments| {
            let result = server
                .dispatch(
                    "tools/call",
                    json!({ "name": name, "arguments": arguments }),
                )
                .unwrap();
            let text: Value =
                serde_json::from_str(result["content"][0]["text"].as_str().unwrap()).unwrap();
            assert_eq!(text, result["structuredContent"]);
            assert_eq!(result["isError"], text.get("error").is_some());
            text
        };
        let other = call("notes_create", json!({"title": "一次性"}));
        let id = other["id"].clone();
        assert_eq!(other["completed"], false);
        assert_eq!(
            call("notes_update", json!({"id": id}))["error"],
            "invalid_arguments"
        );
        assert_eq!(
            call("notes_update", json!({"id": id, "completed": true}))["completed"],
            true
        );
        assert_eq!(
            call("notes_list", json!({"query": "一次性"}))["items"][0]["completed"],
            true
        );
        assert_eq!(
            call("notes_update", json!({"id": id, "completed": false}))["completed"],
            false
        );

        let daily = call(
            "notes_create",
            json!({"title": "每日", "category": "daily"}),
        );
        let daily_id = daily["id"].clone();
        assert_eq!(daily["completed"], false);
        assert_eq!(
            call("notes_update", json!({"id": daily_id, "completed": true}))["completed"],
            true
        );
        assert_eq!(
            call("notes_get", json!({"id": daily_id}))["completed"],
            true
        );
        assert_eq!(
            call("notes_update", json!({"id": daily_id, "completed": false}))["completed"],
            false
        );
    }
}
