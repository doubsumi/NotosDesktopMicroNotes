import { invoke } from "@tauri-apps/api/core";
import type { TaskInput } from "./splitMarkdown";

export interface Task extends TaskInput {
  id: string;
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
