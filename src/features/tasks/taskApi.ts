import { invoke } from "@tauri-apps/api/core";
import type { TaskInput } from "./splitMarkdown";

export interface Task extends TaskInput {
  id: string;
  noteMarkdown: string;
  parentId: string | null;
  category: TaskCategory;
  cancelled: boolean;
}

export type TaskCategory = "daily" | "other";
export type TaskAction = "complete" | "reopen" | "cancel" | "retire";

export interface TaskSnapshot {
  day: string;
  tasks: Task[];
  dailyEvents: {
    taskId: string;
    day: string;
    status: "completed" | "skipped";
  }[];
}

export function listTasks() {
  return invoke<TaskSnapshot>("list_tasks");
}

export function createTasks(tasks: TaskInput[], category: TaskCategory) {
  return invoke<void>("create_tasks", { tasks, category });
}

export function actOnTask(id: string, action: TaskAction, historyDay?: string) {
  return invoke<void>("act_on_task", { id, action, historyDay });
}

export function moveTask(id: string, targetId: string, after: boolean) {
  return invoke<void>("move_task", { id, targetId, after });
}

export function createSubtask(parentId: string, contentMarkdown: string) {
  return invoke<void>("create_subtask", { parentId, contentMarkdown });
}

export function updateTaskNote(id: string, noteMarkdown: string) {
  return invoke<string>("update_task_note", { id, noteMarkdown });
}
