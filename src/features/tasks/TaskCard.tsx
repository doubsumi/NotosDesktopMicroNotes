import { useText } from "../../app/i18n";
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CornerDownRight } from "lucide-react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Task, TaskAction } from "./taskApi";
import { TaskMenu, type MenuPosition } from "./TaskMenu";

export type EditKind = "note" | "subtask";

export interface TaskActions {
  onOpen: (id: string) => void;
  onAction: (id: string, action: TaskAction, historyDay?: string) => void;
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
  onAction,
  onOpen,
  onSave,
  historyDay,
  dragHandle,
}: TaskActions & {
  task: Task;
  pending: boolean;
  historyDay?: string;
  dragHandle?: ReactNode;
}) {
  const t = useText();
  const card = useRef<HTMLElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [menu, setMenu] = useState<MenuPosition | null>(null);
  const [editing, setEditing] = useState<EditKind | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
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

  const editLabel = editing === "note" ? t("备注") : t("子任务");

  return (
    <article
      className="task"
      data-completed={task.completed}
      ref={card}
      tabIndex={0}
      aria-label={isSubtask ? t("子任务") : t("任务")}
      aria-haspopup="menu"
      onPointerDown={(event) => {
        if (event.button === 0) {
          pointerStart.current = { x: event.clientX, y: event.clientY };
        }
      }}
      onPointerUp={(event) => {
        const start = pointerStart.current;
        pointerStart.current = null;
        if (
          !start ||
          event.button !== 0 ||
          Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 5
        )
          return;
        const target = event.target as HTMLElement;
        if (
          target.closest("button, input, textarea, a, [data-task-drag-handle]")
        )
          return;
        if (!editing && !pending) onOpen(task.id);
      }}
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
          <span className="task-card-title">{task.title}</span>
        </div>
        {task.noteMarkdown && editing !== "note" && (
          <TaskContent source={task.noteMarkdown} note />
        )}
      </div>
      <div className="task-status">
        {dragHandle}
        {task.completed && (
          <span className="completion-stamp" aria-hidden="true">
            {t("已完成")}
          </span>
        )}
        <input
          className="task-check"
          type="checkbox"
          aria-label={
            task.completed ? t("已完成，右键可取消完成") : t("完成任务")
          }
          checked={task.completed}
          disabled={task.completed || pending}
          onChange={() => onAction(task.id, "complete")}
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
              maxLength={editing === "subtask" ? 120 : undefined}
              disabled={saving}
              onChange={(event) => setText(event.currentTarget.value)}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="task-editor-actions">
            <button type="button" onClick={finishEditing} disabled={saving}>
              {t("取消")}
            </button>
            <button
              className="task-editor-save"
              type="submit"
              disabled={saving || (editing === "subtask" && !text.trim())}
            >
              {saving ? t("保存中…") : t("保存")}
            </button>
          </div>
        </form>
      )}
      {menu && (
        <TaskMenu
          position={menu}
          onClose={closeMenu}
          actions={[
            ...(task.hasContent
              ? [{ label: t("查看任务内容"), run: () => onOpen(task.id) }]
              : []),
            {
              label: task.completed ? t("取消完成") : t("标记完成"),
              run: () =>
                onAction(
                  task.id,
                  task.completed ? "reopen" : "complete",
                  historyDay,
                ),
            },
            ...(!isSubtask && !task.cancelled
              ? [{ label: t("添加子任务"), run: () => edit("subtask") }]
              : []),
            ...(!task.cancelled
              ? [
                  {
                    label: task.noteMarkdown ? t("编辑备注") : t("添加备注"),
                    run: () => edit("note"),
                  },
                ]
              : []),
            ...(!task.completed
              ? [
                  {
                    label: t("今日取消此任务"),
                    run: () => onAction(task.id, "cancel"),
                  },
                ]
              : []),
            ...(!task.cancelled
              ? [
                  {
                    label:
                      task.category === "daily"
                        ? t("将任务移出日常")
                        : t("移除此任务"),
                    run: () => onAction(task.id, "retire"),
                  },
                ]
              : []),
          ]}
        />
      )}
    </article>
  );
}
