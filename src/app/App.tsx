import { useCallback, useEffect, useRef, useState } from "react";
import { Composer } from "../features/composer/Composer";
import {
  actOnTask,
  createSubtask,
  createTask,
  listTasks,
  moveTask,
  updateTaskNote,
  type TaskAction,
  type TaskCategory,
  type TaskContent,
  type TaskSnapshot,
} from "../features/tasks/taskApi";
import type { EditKind } from "../features/tasks/TaskCard";
import { TaskList } from "../features/tasks/TaskList";
import { taskViews, type TaskPane } from "../features/tasks/taskViews";
import { WindowBar } from "./WindowBar";

export function App() {
  const [snapshot, setSnapshot] = useState<TaskSnapshot | null>(null);
  const [pane, setPane] = useState<TaskPane>("daily");
  const [loadFailed, setLoadFailed] = useState(false);
  const [pending, setPending] = useState<Set<string>>(() => new Set());
  const [feedback, setFeedback] = useState("");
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
    void refresh();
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
    };
  }, [refresh]);

  async function submit(
    title: string,
    content: TaskContent,
    category: TaskCategory,
  ) {
    setFeedback("");
    try {
      await createTask(title, content, category);
      if (category === "daily") setPane("daily");
      else setPane((value) => (value === "completed" ? "other" : value));
      await refresh();
      return true;
    } catch (error) {
      setFeedback(
        error === "invalid_task"
          ? "标题限 120 字，正文限 64 KB。"
          : error === "invalid_images"
            ? "无法保存图片，请检查文件格式和大小。"
            : "任务保存失败，输入内容已保留。",
      );
      return false;
    }
  }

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
  return (
    <div className="app-shell">
      <WindowBar
        active={views ? views.daily.length + views.other.length : null}
        onError={setFeedback}
      />
      <main className="workspace">
        <Composer ready={snapshot !== null} onSubmit={submit} />
        <TaskList
          views={views}
          pane={pane}
          setPane={setPane}
          loadFailed={loadFailed}
          pending={pending}
          onRetry={() => {
            setLoadFailed(false);
            void refresh();
          }}
          onAction={(id: string, action: TaskAction, historyDay?: string) =>
            void mutate(
              id,
              () => actOnTask(id, action, historyDay),
              "任务操作失败，请重试。",
            )
          }
          onMove={(id, targetId, after) =>
            void mutate(
              id,
              () => moveTask(id, targetId, after),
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
    </div>
  );
}
