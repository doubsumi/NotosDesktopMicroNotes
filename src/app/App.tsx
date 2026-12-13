import { useEffect, useState } from "react";
import { Composer } from "../features/composer/Composer";
import { splitMarkdown } from "../features/tasks/splitMarkdown";
import {
  createTasks,
  listTasks,
  setTaskCompleted,
  type Task,
} from "../features/tasks/taskApi";
import { TaskList } from "../features/tasks/TaskList";
import { WindowBar } from "./WindowBar";

export function App() {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [pending, setPending] = useState<Set<string>>(() => new Set());
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    let cancelled = false;
    void listTasks().then(
      (items) => {
        if (!cancelled) setTasks(items);
      },
      () => {
        if (!cancelled) setLoadFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [loadAttempt]);

  async function submit(source: string) {
    setFeedback("");
    try {
      const items = splitMarkdown(source);
      if (!items.length) {
        setFeedback("请输入至少一项任务。");
        return false;
      }
      const added = await createTasks(items);
      setTasks((existing) => [...added, ...(existing ?? [])]);
      return true;
    } catch (error) {
      setFeedback(
        error === "invalid_tasks"
          ? "每次最多添加 100 项，每项最多 64 KB。"
          : "任务保存失败，输入内容已保留。",
      );
      return false;
    }
  }

  async function toggle(id: string, completed: boolean) {
    setFeedback("");
    setPending((current) => new Set(current).add(id));
    try {
      const updated = await setTaskCompleted(id, completed);
      setTasks(
        (current) =>
          current?.map((task) => (task.id === id ? updated : task)) ?? null,
      );
    } catch {
      setFeedback("完成状态更新失败，请重试。");
    } finally {
      setPending((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  }

  return (
    <div className="app-shell">
      <WindowBar
        active={tasks?.filter((task) => !task.completed).length ?? null}
        onError={setFeedback}
      />
      <main className="workspace">
        <Composer ready={tasks !== null} onSubmit={submit} />
        <TaskList
          tasks={tasks ?? []}
          loading={tasks === null && !loadFailed}
          loadFailed={loadFailed}
          pending={pending}
          onRetry={() => {
            setLoadFailed(false);
            setLoadAttempt((attempt) => attempt + 1);
          }}
          onToggle={(id, completed) => void toggle(id, completed)}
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
