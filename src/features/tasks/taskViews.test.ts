import { describe, expect, it } from "vitest";
import type { Task, TaskSnapshot } from "./taskApi";
import { groupTasks, taskViews } from "./taskViews";

const task = (id: string, props: Partial<Task> = {}): Task => ({
  id,
  title: id,
  hasContent: false,
  parentId: null,
  noteMarkdown: "",
  category: "daily",
  cancelled: false,
  completed: false,
  ...props,
});

describe("daily tasks", () => {
  it("returns today's completed and skipped tasks to the list the following day", () => {
    const snapshot: TaskSnapshot = {
      day: "2026-12-14",
      tasks: [
        task("done"),
        task("skipped"),
        task("retired", { cancelled: true }),
        task("other-done", { category: "other", completed: true }),
      ],
      dailyEvents: [
        { day: "2026-12-14", taskId: "done", status: "completed" },
        { day: "2026-12-14", taskId: "skipped", status: "skipped" },
        { day: "2026-12-13", taskId: "retired", status: "completed" },
      ],
    };
    expect(taskViews(snapshot).daily).toEqual([]);
    const next = taskViews({ ...snapshot, day: "2026-12-15" });
    expect(next.daily.map((item) => item.id)).toEqual(["done", "skipped"]);
    expect(
      next.completedDaily.map(({ day, tasks }) => [day, tasks[0].id]),
    ).toEqual([
      ["2026-12-14", "done"],
      ["2026-12-13", "retired"],
    ]);
    expect(next.completedOther.map((item) => item.id)).toEqual(["other-done"]);
  });

  it("keeps a subtask visible when its parent has moved to another panel", () => {
    const child = task("child", { parentId: "parent" });
    expect(groupTasks([child])).toEqual([{ task: child, children: [] }]);
    const parent = task("parent");
    expect(groupTasks([parent, child])).toEqual([
      { task: parent, children: [child] },
    ]);
  });
});
