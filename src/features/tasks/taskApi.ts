import { invoke } from "@tauri-apps/api/core";
import type { TaskInput } from "./splitMarkdown";

export interface Task extends TaskInput {
  id: string;
  noteMarkdown: string;
  parentId: string | null;
}

export function listTasks() {
  return invoke<Task[]>("list_tasks");
}

export function createTasks(tasks: TaskInput[]) {
  return invoke<Task[]>("create_tasks", { tasks });
}

export function setTaskCompleted(id: string, completed: boolean) {
  return invoke<Task>("set_task_completed", { id, completed });
}

export function createSubtask(parentId: string, contentMarkdown: string) {
  return invoke<Task>("create_subtask", { parentId, contentMarkdown });
}

export function updateTaskNote(id: string, noteMarkdown: string) {
  return invoke<string>("update_task_note", { id, noteMarkdown });
}
