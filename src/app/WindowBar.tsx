import { useText, useLanguage } from "./i18n";
import { TooltipButton } from "./TooltipButton";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Pin, PinOff, Square, X } from "lucide-react";
import { useState } from "react";
import appIcon from "../../src-tauri/icons/32x32.png?no-inline";

const edges = [
  "North",
  "NorthEast",
  "East",
  "SouthEast",
  "South",
  "SouthWest",
  "West",
  "NorthWest",
] as const;

interface WindowBarProps {
  active: number | null;
  onError: (message: string) => void;
}

export function WindowBar({ active, onError }: WindowBarProps) {
  const t = useText();
  const english = useLanguage() === "en";
  const [pinned, setPinned] = useState(true);
  const [changingPin, setChangingPin] = useState(false);

  async function operate(action: () => Promise<void>) {
    try {
      await action();
    } catch {
      onError(t("窗口操作失败"));
    }
  }

  async function togglePin() {
    const next = !pinned;
    setChangingPin(true);
    await operate(async () => {
      await getCurrentWindow().setAlwaysOnTop(next);
      setPinned(next);
    });
    setChangingPin(false);
  }

  return (
    <>
      <header className="window-bar" data-tauri-drag-region>
        <div className="brand" data-tauri-drag-region>
          <img src={appIcon} width="20" height="20" alt="" />
          <h1>{english ? "NotosDesktopMicroNotes" : "南风备忘录"}</h1>
        </div>
        <div className="window-actions">
          {active !== null && (
            <span className="active-count">
              {active} {t("项待办")}
            </span>
          )}
          <TooltipButton
            type="button"
            tooltip={pinned ? t("取消窗口置顶") : t("窗口置顶")}
            aria-label={t("窗口置顶")}
            aria-pressed={pinned}
            disabled={changingPin}
            onClick={() => void togglePin()}
          >
            {pinned ? <Pin size={15} /> : <PinOff size={15} />}
          </TooltipButton>
          <TooltipButton
            type="button"
            tooltip={t("最小化")}
            aria-label={t("最小化")}
            onClick={() => void operate(() => getCurrentWindow().minimize())}
          >
            <Minus size={16} strokeWidth={2.5} />
          </TooltipButton>
          <TooltipButton
            type="button"
            tooltip={t("最大化或还原")}
            aria-label={t("最大化或还原")}
            onClick={() =>
              void operate(() => getCurrentWindow().toggleMaximize())
            }
          >
            <Square size={12} />
          </TooltipButton>
          <TooltipButton
            type="button"
            tooltip={t("关闭")}
            aria-label={t("关闭")}
            onClick={() => void operate(() => getCurrentWindow().close())}
          >
            <X size={16} />
          </TooltipButton>
        </div>
      </header>
      {edges.map((edge) => (
        <div
          key={edge}
          className="resize-zone"
          data-edge={edge}
          aria-hidden="true"
          onMouseDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            void operate(() => getCurrentWindow().startResizeDragging(edge));
          }}
        />
      ))}
    </>
  );
}
