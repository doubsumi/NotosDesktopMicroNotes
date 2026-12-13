import { memo, useCallback, useEffect, useRef, useState } from "react";
import { CornerDownRight } from "lucide-react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Task } from "./taskApi";
import { TaskMenu, type MenuPosition } from "./TaskMenu";

export type EditKind = "note" | "subtask";

export interface TaskActions {
  onToggle: (id: string, completed: boolean) => void;
  onSave: (
    id: string,
    kind: EditKind,
    text: string,
  ) => Promise<string | undefined>;
}

const TaskContent = memo(function TaskContent({
  source,
  note = false,
}: {
  source: string;
  note?: boolean;
}) {
  return (
    <div className={note ? "task-content task-note" : "task-content"}>
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        disallowedElements={["img"]}
        components={{ a: ({ children }) => <span>{children}</span> }}
      >
        {source}
      </Markdown>
    </div>
  );
});

export function TaskCard({
  task,
  pending,
  onToggle,
  onSave,
}: TaskActions & {
  task: Task;
  pending: boolean;
}) {
  const card = useRef<HTMLElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [menu, setMenu] = useState<MenuPosition | null>(null);
  const [editing, setEditing] = useState<EditKind | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const closeMenu = useCallback(() => {
    setMenu(null);
    if (
      card.current?.contains(document.activeElement) &&
      document.activeElement !== card.current
    ) {
      card.current.focus({ preventScroll: true });
    }
  }, []);
  const isSubtask = task.parentId !== null;

  useEffect(() => {
    if (editing) {
      input.current?.focus();
      input.current?.setSelectionRange(
        input.current.value.length,
        input.current.value.length,
      );
    }
  }, [editing]);

  function edit(kind: EditKind) {
    setText(kind === "note" ? task.noteMarkdown : "");
    setError("");
    setEditing(kind);
  }

  function finishEditing() {
    setEditing(null);
    card.current?.focus({ preventScroll: true });
  }

  async function save(kind: EditKind) {
    if (saving || (kind === "subtask" && !text.trim())) return;
    setSaving(true);
    setError("");
    try {
      const failure = await onSave(task.id, kind, text);
      if (failure) setError(failure);
      else finishEditing();
    } finally {
      setSaving(false);
    }
  }

  const editLabel = editing === "note" ? "备注" : "子任务";

  return (
    <article
      className="task"
      data-completed={task.completed}
      ref={card}
      tabIndex={0}
      aria-label={isSubtask ? "子任务" : "任务"}
      aria-haspopup="menu"
      onContextMenu={(event) => {
        if (event.target instanceof HTMLTextAreaElement) return;
        event.preventDefault();
        if (!editing && !pending)
          setMenu({ x: event.clientX, y: event.clientY });
      }}
      onKeyDown={(event) => {
        if (
          event.key !== "ContextMenu" &&
          !(event.shiftKey && event.key === "F10")
        )
          return;
        if (editing || pending) return;
        event.preventDefault();
        const { left, bottom } = event.currentTarget.getBoundingClientRect();
        setMenu({ x: left + 8, y: bottom });
      }}
    >
      <div className="task-copy">
        <div className="task-title">
          {isSubtask && (
            <CornerDownRight
              className="subtask-icon"
              size={13}
              aria-hidden="true"
            />
          )}
          <TaskContent source={task.contentMarkdown} />
        </div>
        {task.noteMarkdown && editing !== "note" && (
          <TaskContent source={task.noteMarkdown} note />
        )}
      </div>
      <div className="task-status">
        {task.completed && (
          <span className="completion-stamp" aria-hidden="true">
            已完成
          </span>
        )}
        <input
          className="task-check"
          type="checkbox"
          aria-label={task.completed ? "取消完成" : "完成任务"}
          checked={task.completed}
          disabled={pending}
          onChange={(event) => onToggle(task.id, event.currentTarget.checked)}
        />
      </div>
      {editing && (
        <form
          className="task-editor"
          onSubmit={(event) => {
            event.preventDefault();
            void save(editing);
          }}
        >
          <label>
            {editLabel}
            <textarea
              ref={input}
              value={text}
              rows={2}
              disabled={saving}
              onChange={(event) => setText(event.currentTarget.value)}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="task-editor-actions">
            <button type="button" onClick={finishEditing} disabled={saving}>
              取消
            </button>
            <button
              className="task-editor-save"
              type="submit"
              disabled={saving || (editing === "subtask" && !text.trim())}
            >
              {saving ? "保存中…" : "保存"}
            </button>
          </div>
        </form>
      )}
      {menu && (
        <TaskMenu
          position={menu}
          onClose={closeMenu}
          actions={[
            {
              label: task.completed ? "取消完成" : "标记完成",
              run: () => onToggle(task.id, !task.completed),
            },
            ...(!isSubtask
              ? [{ label: "添加子任务", run: () => edit("subtask") }]
              : []),
            {
              label: task.noteMarkdown ? "编辑备注" : "添加备注",
              run: () => edit("note"),
            },
          ]}
        />
      )}
    </article>
  );
}
