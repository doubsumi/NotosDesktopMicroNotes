import { TaskCard, type TaskActions } from "./TaskCard";
import type { Task } from "./taskApi";

interface TaskListProps extends TaskActions {
  tasks: Task[];
  loading: boolean;
  loadFailed: boolean;
  pending: ReadonlySet<string>;
  onRetry: () => void;
}

export function TaskList({
  tasks,
  loading,
  loadFailed,
  pending,
  onRetry,
  onToggle,
  onSave,
}: TaskListProps) {
  const children = new Map<string | null, Task[]>();
  for (const task of tasks) {
    const siblings = children.get(task.parentId);
    if (siblings) siblings.push(task);
    else children.set(task.parentId, [task]);
  }
  const rootTasks = children.get(null) ?? [];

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
      ) : rootTasks.length === 0 ? (
        <p className="empty">还没有任务</p>
      ) : (
        <ul className="task-list">
          {rootTasks.map((task) => (
            <li key={task.id} className="task-group">
              <TaskCard
                task={task}
                pending={pending.has(task.id)}
                onToggle={onToggle}
                onSave={onSave}
              />
              {children.has(task.id) && (
                <ul className="subtasks" aria-label="子任务">
                  {children.get(task.id)?.map((child) => (
                    <li key={child.id}>
                      <TaskCard
                        task={child}
                        pending={pending.has(child.id)}
                        onToggle={onToggle}
                        onSave={onSave}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
