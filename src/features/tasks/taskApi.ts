import { invoke } from "@tauri-apps/api/core";
export interface Task {
  id: string;
  title: string;
  completed: boolean;
  hasContent: boolean;
  noteMarkdown: string;
  parentId: string | null;
  category: TaskCategory;
  cancelled: boolean;
  todayOrder: number;
}

export interface TaskImage {
  id: number;
  mimeType: string;
  dataBase64: string;
}

export interface TaskContent {
  contentMarkdown: string;
  images: TaskImage[];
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

export function createTask(
  title: string,
  content: TaskContent,
  category: TaskCategory,
) {
  return invoke<void>("create_task", { task: { title, ...content }, category });
}

export function getTaskContent(id: string) {
  return invoke<TaskContent & { title: string }>("get_task_content", { id });
}

export function updateTaskContent(
  id: string,
  title: string,
  contentMarkdown: string,
) {
  return invoke<TaskContent & { title: string }>("update_task_content", {
    id,
    title,
    contentMarkdown,
  });
}

export function openWebLink(url: string) {
  return invoke<void>("open_web_link", { url });
}

export function actOnTask(id: string, action: TaskAction, historyDay?: string) {
  return invoke<void>("act_on_task", { id, action, historyDay });
}

export function moveTask(
  id: string,
  targetId: string,
  after: boolean,
  today: boolean,
) {
  return invoke<void>("move_task", { id, targetId, after, today });
}

export function openTaskWindow(taskId?: string, category?: TaskCategory) {
  return invoke<void>("open_task_window", { taskId, category });
}

export function createSubtask(parentId: string, title: string) {
  return invoke<void>("create_subtask", { parentId, title });
}

export function updateTaskNote(id: string, noteMarkdown: string) {
  return invoke<string>("update_task_note", { id, noteMarkdown });
}
