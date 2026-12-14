import { TooltipButton } from "./TooltipButton";
import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { Moon, Plus, Settings, Sun } from "lucide-react";
import {
  actOnTask,
  createSubtask,
  listTasks,
  moveTask,
  openTaskWindow,
  updateTaskNote,
  type TaskAction,
  type Task,
  type TaskSnapshot,
} from "../features/tasks/taskApi";
import type { EditKind } from "../features/tasks/TaskCard";
import { TaskList } from "../features/tasks/TaskList";
import { taskViews, type TaskPane } from "../features/tasks/taskViews";
import { WindowBar } from "./WindowBar";
import { Composer } from "../features/composer/Composer";
import { SettingsPanel } from "./SettingsPanel";
import type { useTheme } from "./useTheme";

export function App({
  theme,
  pending: themePending,
  toggleTheme,
}: ReturnType<typeof useTheme>) {
  const [snapshot, setSnapshot] = useState<TaskSnapshot | null>(null);
  const [pane, setPane] = useState<TaskPane>("today");
  const [loadFailed, setLoadFailed] = useState(false);
  const [pending, setPending] = useState<Set<string>>(() => new Set());
  const [feedback, setFeedback] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [wide, setWide] = useState(() => window.innerWidth >= 680);
  const [departing, setDeparting] = useState<Map<string, Task>>(new Map());
  const loadSequence = useRef(0);
  const busyIds = useRef(new Set<string>());

  const refresh = useCallback(async () => {
    const request = ++loadSequence.current;
    try {
      const data = await listTasks();
      if (request === loadSequence.current) {
        setSnapshot(data);
        setLoadFailed(false);
      }
    } catch {
      if (request === loadSequence.current) setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    const onResize = () => setWide(window.innerWidth >= 680);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    void refresh();
    const subscription = listen("tasks-changed", () => void refresh(), {
      target: { kind: "WebviewWindow", label: "main" },
    });
    void subscription.catch(() => {});
    let timer: number;
    function nextDay() {
      window.clearTimeout(timer);
      const now = new Date();
      const midnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
      );
      timer = window.setTimeout(sync, midnight.getTime() - now.getTime() + 100);
    }
    function sync() {
      void refresh();
      nextDay();
    }
    nextDay();
    window.addEventListener("focus", sync);
    return () => {
      loadSequence.current += 1;
      window.clearTimeout(timer);
      window.removeEventListener("focus", sync);
      void subscription.then((unlisten) => unlisten()).catch(() => {});
    };
  }, [refresh]);

  async function mutate(
    id: string,
    operation: () => Promise<void>,
    message: string,
  ) {
    if (busyIds.current.has(id)) return;
    busyIds.current.add(id);
    setPending(new Set(busyIds.current));
    setFeedback("");
    try {
      await operation();
      await refresh();
    } catch {
      setFeedback(message);
    } finally {
      busyIds.current.delete(id);
      setPending(new Set(busyIds.current));
    }
  }

  async function saveTaskDetails(id: string, kind: EditKind, text: string) {
    try {
      if (kind === "subtask") await createSubtask(id, text);
      else await updateTaskNote(id, text);
      await refresh();
    } catch (error) {
      return error === "invalid_note" || error === "invalid_task"
        ? kind === "subtask"
          ? "标题限单行 120 字。"
          : "备注最多 64 KB。"
        : "保存失败，输入内容已保留。";
    }
  }

  const views = snapshot ? taskViews(snapshot) : null;

  function act(id: string, action: TaskAction, historyDay?: string) {
    if (busyIds.current.has(id)) return;
    const animate = pane === "today" && action === "complete";
    const task = animate
      ? views?.today.find((item) => item.id === id)
      : undefined;
    void mutate(
      id,
      async () => {
        if (
          !task ||
          window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ) {
          await actOnTask(id, action, historyDay);
          return;
        }
        await actOnTask(id, action, historyDay);
        setDeparting((current) =>
          new Map(current).set(id, { ...task, completed: true }),
        );
        await new Promise<void>((resolve) => window.setTimeout(resolve, 520));
      },
      "任务操作失败，请重试。",
    ).finally(() => {
      if (!task) return;
      setDeparting((current) => {
        if (!current.has(id)) return current;
        const next = new Map(current);
        next.delete(id);
        return next;
      });
    });
  }

  function showTaskWindow(taskId?: string) {
    const category = pane === "daily" ? "daily" : "other";
    void openTaskWindow(taskId, taskId ? undefined : category).catch(() =>
      setFeedback("无法打开任务窗口。"),
    );
  }

  const themeLabel = theme === "night" ? "切换到白昼模式" : "切换到黑夜模式";

  return (
    <div className="app-shell">
      <WindowBar active={views?.today.length ?? null} onError={setFeedback} />
      <main className="workspace">
        <aside className="quick-entry">
          {wide ? (
            <Composer
              defaultCategory={pane === "daily" ? "daily" : "other"}
              inline
            />
          ) : (
            <TooltipButton
              type="button"
              className="quick-entry-trigger"
              tooltip="录入任务"
              aria-label="录入任务"
              onClick={() => showTaskWindow()}
            >
              <Plus size={17} aria-hidden="true" />
            </TooltipButton>
          )}
        </aside>
        <TaskList
          views={views}
          pane={pane}
          setPane={setPane}
          loadFailed={loadFailed}
          pending={pending}
          departing={departing}
          onRetry={() => {
            setLoadFailed(false);
            void refresh();
          }}
          onAction={act}
          onOpen={showTaskWindow}
          onMove={(id, targetId, after) =>
            void mutate(
              id,
              () => moveTask(id, targetId, after, pane === "today"),
              "任务排序失败，请重试。",
            )
          }
          onSave={saveTaskDetails}
        />
      </main>
      {feedback && (
        <p className="feedback" role="alert">
          {feedback}
        </p>
      )}
      <footer className="utility-bar">
        <TooltipButton
          type="button"
          className="utility-button"
          tooltip="设置"
          aria-label="设置"
          aria-haspopup="dialog"
          onClick={() => setSettingsOpen(true)}
        >
          <Settings size={16} aria-hidden="true" />
        </TooltipButton>
        <TooltipButton
          type="button"
          className="utility-button"
          tooltip={themeLabel}
          aria-label={themeLabel}
          disabled={themePending}
          onClick={() =>
            void toggleTheme().catch(() => setFeedback("无法保存显示模式。"))
          }
        >
          {theme === "night" ? (
            <Sun size={16} aria-hidden="true" />
          ) : (
            <Moon size={16} aria-hidden="true" />
          )}
        </TooltipButton>
      </footer>
      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
