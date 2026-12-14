import { useLanguage, useText } from "../../app/i18n";
import { TooltipButton } from "../../app/TooltipButton";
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
  departing: ReadonlyMap<string, Task>;
  onRetry: () => void;
  onMove: (id: string, targetId: string, after: boolean) => void;
}

const panes: {
  id: TaskPane;
  label: Parameters<ReturnType<typeof useText>>[0];
}[] = [
  { id: "today", label: "今日任务" },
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
  departing,
  onRetry,
  onMove,
  onAction,
  onOpen,
  onSave,
}: TaskListProps) {
  const t = useText();
  const english = useLanguage() === "en";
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
      (pane === "today" ||
        (dragged.category === task.category &&
          dragged.parentId === task.parentId))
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
        data-departing={
          pane === "today" && departing.has(task.id) ? "" : undefined
        }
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
          onOpen={onOpen}
          onSave={onSave}
          dragHandle={
            sortable ? (
              <TooltipButton
                type="button"
                className="task-grip"
                tooltip={t("拖动排序，或按 Ctrl 加方向键")}
                aria-label={t("拖动排序")}
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData(
                    "application/x-notos-task",
                    task.id,
                  );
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
              </TooltipButton>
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
          <ul className="subtasks" aria-label={t("子任务")}>
            {children.map((child) => (
              <li key={child.id}>{renderCard(child, children, historyDay)}</li>
            ))}
          </ul>
        )}
      </li>
    ));
  }

  const todayById = new Map(views?.today.map((task) => [task.id, task]));
  for (const [id, task] of departing) todayById.set(id, task);
  const today = [...todayById.values()].sort(
    (left, right) => right.todayOrder - left.todayOrder,
  );
  const showToday = pane === "today" && today.length > 0;
  const showDaily = pane === "daily" && !!views?.daily.length;
  const showOther = pane === "other" && !!views?.other.length;
  const showCompleted =
    pane === "completed" &&
    !!(views?.completedDaily.length || views?.completedOther.length);

  return (
    <section className="pane tasks" aria-labelledby="tasks-heading">
      <div className="pane-heading task-heading">
        <h2 id="tasks-heading">{t("我的任务")}</h2>
        <div className="task-tags" role="group" aria-label={t("任务面板")}>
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
              {t(label)}
            </button>
          ))}
        </div>
      </div>
      {loadFailed ? (
        <div className="empty">
          <p role="alert">{t("无法加载最新任务。")}</p>
          <button className="retry" type="button" onClick={onRetry}>
            {t("重试")}
          </button>
        </div>
      ) : !views ? (
        <p className="empty" role="status">
          {t("正在加载任务…")}
        </p>
      ) : !(showToday || showDaily || showOther || showCompleted) ? (
        <p className="empty">
          {pane === "completed" ? t("还没有已完成任务") : t("还没有待办任务")}
        </p>
      ) : (
        <div className="task-scroll" key={pane}>
          {showToday && (
            <ul className="task-list" aria-label={t("今日任务")}>
              {today.map((task) => (
                <li className="task-group" key={task.id}>
                  {renderCard(task, today)}
                </li>
              ))}
            </ul>
          )}
          {showDaily && (
            <ul className="task-list" aria-label={t("日常任务")}>
              {renderGroups(views.daily, views.day)}
            </ul>
          )}
          {showOther && (
            <ul className="task-list" aria-label={t("其他任务")}>
              {renderGroups(views.other)}
            </ul>
          )}
          {showCompleted && (
            <ul className="task-list" aria-label={t("已完成任务")}>
              {views.completedDaily.map(({ day, tasks }) => (
                <li key={day} className="history-card task-group">
                  <details>
                    <summary>
                      <time dateTime={day}>
                        {day.replaceAll("-", "/")}
                        {english ? " " : ""}
                        {t("日常任务")}
                      </time>
                      <span>
                        {tasks.length} {t("项")}
                      </span>
                    </summary>
                    <ul className="task-list">{renderGroups(tasks, day)}</ul>
                  </details>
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
