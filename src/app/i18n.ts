import { createContext, useCallback, useContext } from "react";

export type Language = "zh" | "en";

const messages = {
  窗口操作失败: "Window operation failed.",
  项待办: "pending",
  取消窗口置顶: "Unpin window",
  窗口置顶: "Pin window",
  最小化: "Minimize",
  最大化: "Maximize",
  还原: "Restore",
  关闭: "Close",
  关闭窗口: "Close window",
  "标题限单行 120 字。": "Use a single-line title of up to 120 characters.",
  "备注最多 64 KB。": "Notes are limited to 64 KB.",
  "保存失败，输入内容已保留。": "Could not save. Your input has been kept.",
  "任务操作失败，请重试。": "Task action failed. Try again.",
  "无法打开任务窗口。": "Could not open the task window.",
  切换到白昼模式: "Switch to light mode",
  切换到黑夜模式: "Switch to dark mode",
  录入任务: "New task",
  "任务排序失败，请重试。": "Could not reorder tasks. Try again.",
  设置: "Settings",
  "无法保存显示模式。": "Could not save the display mode.",
  日常任务: "Daily tasks",
  其他任务: "Other tasks",
  今日任务: "Today",
  已完成任务: "Completed",
  "标题限 120 字，正文限 64 KB。":
    "Titles are limited to 120 characters and the body to 64 KB.",
  "无法保存图片，请检查文件格式和大小。":
    "Could not save the image. Check the format and size.",
  "任务保存失败，输入内容已保留。":
    "Could not save the task. Your input has been kept.",
  "支持 PNG、JPEG、GIF 和 WebP。最多 8 张，每张 5 MB，总计 15 MB。":
    "Use PNG, JPEG, GIF or WebP. Up to 8 images, 5 MB each and 15 MB total.",
  "任务正文 Markdown": "Task body in Markdown",
  "正文（可选，支持 Markdown）": "Body (optional, supports Markdown)",
  录入任务分类: "Task category",
  标题: "Title",
  "正在添加…": "Adding…",
  添加任务: "Add task",
  备注: "Note",
  子任务: "Subtask",
  任务: "Task",
  已完成: "Done",
  "已完成，右键可取消完成": "Done. Use the context menu to reopen.",
  完成任务: "Complete task",
  取消: "Cancel",
  "保存中…": "Saving…",
  保存: "Save",
  查看任务内容: "View task details",
  取消完成: "Reopen",
  标记完成: "Mark complete",
  添加子任务: "Add subtask",
  编辑备注: "Edit note",
  添加备注: "Add note",
  今日取消此任务: "Skip today",
  将任务移出日常: "Remove from daily tasks",
  移除此任务: "Remove task",
  任务操作: "Task actions",
  "拖动排序，或按 Ctrl 加方向键":
    "Drag to reorder, or press Ctrl and an arrow key",
  拖动排序: "Reorder",
  我的任务: "My tasks",
  任务面板: "Task views",
  "无法加载最新任务。": "Could not refresh tasks.",
  重试: "Retry",
  "正在加载任务…": "Loading tasks…",
  还没有已完成任务: "No completed tasks yet",
  还没有待办任务: "No pending tasks yet",
  项: "tasks",
  "无法加载任务内容。": "Could not load task details.",
  任务内容: "Task details",
  "任务内容保存失败。": "Could not save task details.",
  "任务已不存在。": "This task no longer exists.",
  预览: "Preview",
  图片: "Image",
  "（未嵌入）": " (not embedded)",
  "无法打开链接。": "Could not open the link.",
  "正在加载任务内容…": "Loading task details…",
  "无法读取开机自启动状态。": "Could not read the start-at-login setting.",
  "系统未应用开机自启动设置。":
    "The system did not apply the start-at-login setting.",
  "无法更新开机自启动设置。": "Could not update start at login.",
  关闭设置: "Close settings",
  开机自启动: "Start at login",
  "无法保存背景图。": "Could not save the background image.",
  "无法保存透明度。": "Could not save opacity.",
  界面语言: "Language",
  背景图: "Background image",
  透明度: "Opacity",
  移除背景图: "Remove background",
  应用: "Apply",
  "正在应用背景图…": "Applying background…",
  "已应用背景图。": "Background applied.",
  "正在移除背景图…": "Removing background…",
  "已移除背景图。": "Background removed.",
  "正在保存透明度…": "Saving opacity…",
  "透明度已保存。": "Opacity saved.",
  选择图片: "Choose image",
  "无法保存界面语言。": "Could not save the language.",
  "支持 PNG、JPEG、GIF 和 WebP，最大 15 MB。":
    "Use PNG, JPEG, GIF or WebP, up to 15 MB.",
  调整录入面板宽度: "Resize the task entry panel",
  关于: "About",
  作者: "Author",
  版本号: "Version",
} as const;

export const LanguageContext = createContext<Language>("zh");

export function useLanguage() {
  return useContext(LanguageContext);
}

export function useText() {
  const language = useLanguage();
  return useCallback(
    (message: keyof typeof messages) =>
      language === "en" ? messages[message] : message,
    [language],
  );
}
