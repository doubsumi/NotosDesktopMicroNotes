import type { Task, TaskSnapshot } from "./taskApi";

export type TaskPane = "daily" | "other" | "completed";

export interface TaskGroup {
  task: Task;
  children: Task[];
}

export function groupTasks(tasks: Task[]): TaskGroup[] {
  const parents = new Set(
    tasks.filter((task) => task.parentId === null).map((task) => task.id),
  );
  const groups = new Map<string, Task[]>();
  for (const task of tasks) {
    if (task.parentId === null || !parents.has(task.parentId)) continue;
    const children = groups.get(task.parentId);
    if (children) children.push(task);
    else groups.set(task.parentId, [task]);
  }
  return tasks
    .filter((task) => task.parentId === null || !parents.has(task.parentId))
    .map((task) => ({ task, children: groups.get(task.id) ?? [] }));
}

export function taskViews(snapshot: TaskSnapshot) {
  const handledToday = new Set<string>();
  const dates = new Map<string, Set<string>>();
  for (const event of snapshot.dailyEvents) {
    if (event.day === snapshot.day) handledToday.add(event.taskId);
    if (event.status !== "completed") continue;
    const ids = dates.get(event.day);
    if (ids) ids.add(event.taskId);
    else dates.set(event.day, new Set([event.taskId]));
  }

  const daily: Task[] = [];
  const other: Task[] = [];
  const completedOther: Task[] = [];
  for (const task of snapshot.tasks) {
    if (task.cancelled) continue;
    if (task.category === "daily") {
      if (!handledToday.has(task.id)) daily.push(task);
    } else if (task.completed) {
      completedOther.push(task);
    } else {
      other.push(task);
    }
  }

  const byId = new Map(snapshot.tasks.map((task) => [task.id, task]));
  const completedDaily = [...dates.keys()]
    .sort()
    .reverse()
    .map((day) => {
      const tasks = [...(dates.get(day) ?? [])].flatMap((id) => {
        const task = byId.get(id);
        return task ? [{ ...task, completed: true }] : [];
      });
      return { day, tasks };
    });
  return { daily, other, completedOther, completedDaily };
}
