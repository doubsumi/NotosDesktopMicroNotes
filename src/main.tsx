import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { Composer } from "./features/composer/Composer";
import { TaskDetails } from "./features/tasks/TaskDetails";
import { useTheme } from "./app/useTheme";
import { LanguageContext } from "./app/i18n";
import "./styles/global.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing React mount point");
const search = new URLSearchParams(window.location.search);
const taskId = search.get("task");
const composeCategory = search.get("category") === "daily" ? "daily" : "other";

function Application() {
  const theme = useTheme();
  return (
    <LanguageContext.Provider value={theme.language}>
      {theme.background.imageUrl && (
        <img
          className="app-background"
          src={theme.background.imageUrl}
          alt=""
        />
      )}
      {taskId ? (
        <TaskDetails taskId={taskId} />
      ) : search.has("compose") ? (
        <Composer defaultCategory={composeCategory} />
      ) : (
        <App {...theme} />
      )}
    </LanguageContext.Provider>
  );
}

createRoot(root).render(
  <StrictMode>
    <Application />
  </StrictMode>,
);
