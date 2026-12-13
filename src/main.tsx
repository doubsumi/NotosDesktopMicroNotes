import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { Composer } from "./features/composer/Composer";
import { TaskDetails } from "./features/tasks/TaskDetails";
import "./styles/global.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing React mount point");
const search = new URLSearchParams(window.location.search);
const taskId = search.get("task");

createRoot(root).render(
  <StrictMode>
    {taskId ? (
      <TaskDetails taskId={taskId} />
    ) : search.has("compose") ? (
      <Composer />
    ) : (
      <App />
    )}
  </StrictMode>,
);
