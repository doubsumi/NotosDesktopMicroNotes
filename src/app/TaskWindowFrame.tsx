import { useText } from "./i18n";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { X } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { TooltipButton } from "./TooltipButton";

export function TaskWindowFrame({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const t = useText();
  function close() {
    void getCurrentWindow().close();
  }

  useEffect(() => {
    function dismiss(event: KeyboardEvent) {
      if (
        event.key === "Escape" &&
        !event.isComposing &&
        !event.defaultPrevented
      )
        close();
    }
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, []);

  return (
    <main className="task-window">
      <header className="task-details-heading" data-tauri-drag-region>
        <h1 data-tauri-drag-region>{title}</h1>
        <TooltipButton
          type="button"
          aria-label={t("关闭窗口")}
          tooltip={t("关闭窗口")}
          onClick={close}
        >
          <X size={17} />
        </TooltipButton>
      </header>
      {children}
    </main>
  );
}
