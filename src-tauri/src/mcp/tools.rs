use serde_json::{Value, json};

fn tool(name: &str, description: &str, read_only: bool, destructive: bool, schema: Value) -> Value {
    json!({
        "name": name,
        "description": description,
        "inputSchema": schema,
        "annotations": {
            "readOnlyHint": read_only,
            "destructiveHint": destructive,
            "openWorldHint": false
        }
    })
}

pub(super) fn definitions() -> Vec<Value> {
    let id = json!({"type": "string", "description": "Opaque note ID from a tool result."});
    let version = json!({"type": "string", "description": "Pass the exact updatedAt value from a previous read to detect concurrent changes."});
    let title = json!({"type": "string", "minLength": 1, "maxLength": 120});
    let body = json!({"type": "string", "description": "Markdown, up to 64 KiB in UTF-8. Use attachment:<id> for embedded images."});
    let note = json!({"type": "string", "description": "Separate task note in Markdown, up to 64 KiB in UTF-8."});
    let category = json!({"type": "string", "enum": ["daily", "other"]});
    let images = json!({
        "type": "array", "maxItems": 8,
        "description": "Full set of embedded images. Max 5 MiB each and 15 MiB total before Base64 encoding.",
        "items": {
            "type": "object",
            "additionalProperties": false,
            "properties": {
                "id": {"type": "integer", "minimum": 1, "maximum": u32::MAX},
                "mimeType": {"type": "string", "enum": ["image/png", "image/jpeg", "image/gif", "image/webp"]},
                "dataBase64": {"type": "string"}
            },
            "required": ["id", "mimeType", "dataBase64"]
        }
    });
    vec![
        tool(
            "notes_list",
            "Search active notes by a literal text substring in their title, Markdown or note. Returns a page of summaries and nextCursor.",
            true,
            false,
            json!({"type": "object", "additionalProperties": false, "properties": {
                "query": {"type": "string", "maxLength": 256},
                "category": category,
                "limit": {"type": "integer", "minimum": 1, "maximum": 100, "default": 20},
                "cursor": {"type": "string", "description": "nextCursor from the previous page with the same filters."}
            }}),
        ),
        tool(
            "notes_get",
            "Read one active note with its Markdown, separate note and embedded image metadata.",
            true,
            false,
            json!({"type": "object", "additionalProperties": false, "required": ["id"], "properties": {
                "id": id,
                "includeImages": {"type": "boolean", "default": false, "description": "Include Base64 image data."}
            }}),
        ),
        tool(
            "notes_create",
            "Create one note or subtask and return its details. Top-level notes default to other; subtasks inherit their parent's category.",
            false,
            false,
            json!({"type": "object", "additionalProperties": false, "required": ["title"], "properties": {
                "title": title, "contentMarkdown": body, "noteMarkdown": note, "category": category,
                "parentId": id, "images": images
            }}),
        ),
        tool(
            "notes_update",
            "Edit part of one active note and return its new details. Omitted fields are preserved. An empty images array clears all images. completed toggles a one-off note or records today's check-in for a recurring note.",
            false,
            true,
            json!({"type": "object", "additionalProperties": false, "required": ["id"], "properties": {
                "id": id, "ifUpdatedAt": version, "title": title, "contentMarkdown": body,
                "noteMarkdown": note, "images": images,
                "completed": {"type": "boolean", "description": "true completes the note, false reopens it. Recurring notes keep their completion history."}
            }, "anyOf": [
                {"required": ["title"]}, {"required": ["contentMarkdown"]},
                {"required": ["noteMarkdown"]}, {"required": ["images"]},
                {"required": ["completed"]}
            ]}),
        ),
        tool(
            "notes_delete",
            "Remove a note and its subtasks from active notes. Recurring completion history is preserved.",
            false,
            true,
            json!({"type": "object", "additionalProperties": false, "required": ["id"], "properties": {
                "id": id, "ifUpdatedAt": version
            }}),
        ),
    ]
}
