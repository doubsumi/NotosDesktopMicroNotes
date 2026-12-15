import { useLanguage, useText } from "../../app/i18n";
import { TooltipButton } from "../../app/TooltipButton";
import { GripVertical } from "lucide-react";
import { useTaskDrag, type MoveTask } from "./useTaskDrag";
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
  onMove: MoveTask;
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
  const drag = useTaskDrag(onMove, (id) => {
    if (!pending.has(id)) onOpen(id);
  });

  function renderCard(task: Task, peers: Task[], historyDay?: string) {
    const sortable =
      pane !== "completed" && peers.length > 1 && !pending.has(task.id);
    return (
      <div
        className="sortable-task"
        data-task-id={task.id}
        data-departing={
          pane === "today" && departing.has(task.id) ? "" : undefined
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
                    void onMove(task.id, target.id, after);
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

  function sortableRow(task: Task) {
    if (pane === "completed") return {};
    const locked = pending.size > 0 || departing.size > 0;
    return {
      "data-task-row": task.id,
      "data-sort-disabled": locked ? "" : undefined,
      ...drag.rowHandlers,
    };
  }

  function renderGroups(tasks: Task[], historyDay?: string) {
    const groups = groupTasks(tasks);
    return groups.map(({ task, children }) => (
      <li key={task.id} className="task-group" {...sortableRow(task)}>
        {renderCard(
          task,
          tasks.filter((item) => item.parentId === task.parentId),
          historyDay,
        )}
        {children.length > 0 && (
          <ul className="subtasks" aria-label={t("子任务")}>
            {children.map((child) => (
              <li key={child.id} {...sortableRow(child)}>
                {renderCard(child, children, historyDay)}
              </li>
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
                drag.reset();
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
        <div
          className="task-scroll"
          key={pane}
          onClick={(event) => {
            const target = event.target as HTMLElement;
            if (
              target.closest(
                "button, input, textarea, a, [data-task-drag-handle]",
              )
            )
              return;
            const card = target.closest<HTMLElement>(".task");
            const taskId =
              card?.closest<HTMLElement>("[data-task-row]")?.dataset.taskRow ??
              target.closest<HTMLElement>("[data-task-id]")?.dataset.taskId;
            if (taskId && !pending.has(taskId)) onOpen(taskId);
          }}
        >
          {showToday && (
            <ul className="task-list" aria-label={t("今日任务")}>
              {today.map((task) => (
                <li className="task-group" key={task.id} {...sortableRow(task)}>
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
