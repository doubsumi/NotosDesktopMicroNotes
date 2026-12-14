import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { Composer } from "./features/composer/Composer";
import { TaskDetails } from "./features/tasks/TaskDetails";
import { useTheme } from "./app/useTheme";
import "./styles/global.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing React mount point");
const search = new URLSearchParams(window.location.search);
const taskId = search.get("task");
const composeCategory = search.get("category") === "daily" ? "daily" : "other";

function Application() {
  const theme = useTheme();
  if (taskId) return <TaskDetails taskId={taskId} />;
  if (search.has("compose"))
    return <Composer defaultCategory={composeCategory} />;
  return <App {...theme} />;
}

createRoot(root).render(
  <StrictMode>
    <Application />
  </StrictMode>,
);
