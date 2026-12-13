import { memo } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Task } from "./taskApi";

interface TaskListProps {
  tasks: Task[];
  loading: boolean;
  loadFailed: boolean;
  pending: ReadonlySet<string>;
  onRetry: () => void;
  onToggle: (id: string, completed: boolean) => void;
}

const TaskContent = memo(function TaskContent({ source }: { source: string }) {
  return (
    <div className="task-content">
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

export function TaskList({
  tasks,
  loading,
  loadFailed,
  pending,
  onRetry,
  onToggle,
}: TaskListProps) {
  return (
    <section className="pane tasks" aria-labelledby="tasks-heading">
      <h2 id="tasks-heading">我的任务</h2>
      {loading ? (
        <p className="empty" role="status">
          正在加载任务…
        </p>
      ) : loadFailed ? (
        <div className="empty">
          <p role="alert">无法加载任务。</p>
          <button className="retry" type="button" onClick={onRetry}>
            重试
          </button>
        </div>
      ) : tasks.length === 0 ? (
        <p className="empty">还没有任务</p>
      ) : (
        <ul className="task-list">
          {tasks.map((task) => (
            <li key={task.id} className="task" data-completed={task.completed}>
              <TaskContent source={task.contentMarkdown} />
              <input
                className="task-check"
                type="checkbox"
                aria-label={task.completed ? "重新打开任务" : "完成任务"}
                checked={task.completed}
                disabled={pending.has(task.id)}
                onChange={(event) =>
                  onToggle(task.id, event.currentTarget.checked)
                }
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
