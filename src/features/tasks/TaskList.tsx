import { GripVertical } from "lucide-react";
import { useState, type DragEvent } from "react";
import { TaskCard, type TaskActions } from "./TaskCard";
import type { Task } from "./taskApi";
import { groupTasks, taskViews, type TaskPane } from "./taskViews";

interface TaskListProps extends TaskActions {
  views: ReturnType<typeof taskViews> | null;
  pane: TaskPane;
  setPane: (pane: TaskPane) => void;
  loadFailed: boolean;
  pending: ReadonlySet<string>;
  onRetry: () => void;
  onMove: (id: string, targetId: string, after: boolean) => void;
}

const panes: { id: TaskPane; label: string }[] = [
  { id: "daily", label: "日常任务" },
  { id: "other", label: "其他任务" },
  { id: "completed", label: "已完成任务" },
];

export function TaskList({
  views,
  pane,
  setPane,
  loadFailed,
  pending,
  onRetry,
  onMove,
  onAction,
  onSave,
}: TaskListProps) {
  const [dragged, setDragged] = useState<Task | null>(null);
  const [drop, setDrop] = useState<{ id: string; after: boolean } | null>(null);

  function endDrag() {
    setDragged(null);
    setDrop(null);
  }

  function canDropOn(task: Task) {
    return (
      dragged !== null &&
      dragged.id !== task.id &&
      !pending.has(task.id) &&
      dragged.category === task.category &&
      dragged.parentId === task.parentId
    );
  }

  function belowMiddle(event: DragEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    return event.clientY > box.top + box.height / 2;
  }

  function renderCard(task: Task, peers: Task[], historyDay?: string) {
    const sortable =
      pane !== "completed" && peers.length > 1 && !pending.has(task.id);
    return (
      <div
        className="sortable-task"
        data-drop={
          drop?.id === task.id ? (drop.after ? "after" : "before") : undefined
        }
        onDragOver={
          sortable
            ? (event) => {
                if (!canDropOn(task)) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                const after = belowMiddle(event);
                if (drop?.id !== task.id || drop.after !== after)
                  setDrop({ id: task.id, after });
              }
            : undefined
        }
        onDragLeave={(event) => {
          if (
            drop?.id === task.id &&
            !event.currentTarget.contains(event.relatedTarget as Node | null)
          )
            setDrop(null);
        }}
        onDrop={
          sortable
            ? (event) => {
                if (!dragged || !canDropOn(task)) return;
                event.preventDefault();
                onMove(dragged.id, task.id, belowMiddle(event));
                endDrag();
              }
            : undefined
        }
      >
        <TaskCard
          task={task}
          historyDay={historyDay}
          pending={pending.has(task.id)}
          onAction={onAction}
          onSave={onSave}
          dragHandle={
            sortable ? (
              <button
                type="button"
                className="task-grip"
                title="拖动排序，或按 Ctrl 加方向键"
                aria-label="拖动排序"
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", task.id);
                  setDragged(task);
                }}
                onDragEnd={endDrag}
                onKeyDown={(event) => {
                  if (
                    !event.ctrlKey ||
                    (event.key !== "ArrowUp" && event.key !== "ArrowDown")
                  )
                    return;
                  event.preventDefault();
                  const after = event.key === "ArrowDown";
                  const index = peers.findIndex((peer) => peer.id === task.id);
                  const target = peers[index + (after ? 1 : -1)];
                  if (target && !pending.has(target.id))
                    onMove(task.id, target.id, after);
                }}
              >
                <GripVertical size={13} />
              </button>
            ) : undefined
          }
        />
      </div>
    );
  }

  function renderGroups(tasks: Task[], historyDay?: string) {
    const groups = groupTasks(tasks);
    return groups.map(({ task, children }) => (
      <li key={task.id} className="task-group">
        {renderCard(
          task,
          tasks.filter((item) => item.parentId === task.parentId),
          historyDay,
        )}
        {children.length > 0 && (
          <ul className="subtasks" aria-label="子任务">
            {children.map((child) => (
              <li key={child.id}>{renderCard(child, children, historyDay)}</li>
            ))}
          </ul>
        )}
      </li>
    ));
  }

  const showDaily = pane === "daily" && !!views?.daily.length;
  const showOther = pane !== "completed" && !!views?.other.length;
  const showCompleted =
    pane === "completed" &&
    !!(views?.completedDaily.length || views?.completedOther.length);

  return (
    <section className="pane tasks" aria-labelledby="tasks-heading">
      <div className="pane-heading task-heading">
        <h2 id="tasks-heading">我的任务</h2>
        <div className="task-tags" role="group" aria-label="任务面板">
          {panes.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={pane === id}
              onClick={() => {
                endDrag();
                setPane(id);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {loadFailed ? (
        <div className="empty">
          <p role="alert">无法加载最新任务。</p>
          <button className="retry" type="button" onClick={onRetry}>
            重试
          </button>
        </div>
      ) : !views ? (
        <p className="empty" role="status">
          正在加载任务…
        </p>
      ) : !(showDaily || showOther || showCompleted) ? (
        <p className="empty">
          {pane === "completed" ? "还没有已完成任务" : "还没有待办任务"}
        </p>
      ) : (
        <div className="task-scroll" key={pane}>
          {showDaily && (
            <ul className="task-list" aria-label="日常任务">
              {renderGroups(views.daily)}
            </ul>
          )}
          {showOther && (
            <div className="other-task-section">
              {pane === "daily" && (
                <h3 className="task-section-title">其他任务</h3>
              )}
              <ul className="task-list" aria-label="其他任务">
                {renderGroups(views.other)}
              </ul>
            </div>
          )}
          {showCompleted && (
            <ul className="task-list" aria-label="已完成任务">
              {views.completedDaily.map(({ day, tasks }) => (
                <li key={day} className="history-card task-group">
                  <h3>
                    <time dateTime={day}>{day}</time>
                  </h3>
                  <ul className="task-list">{renderGroups(tasks, day)}</ul>
                </li>
              ))}
              {renderGroups(views.completedOther)}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
