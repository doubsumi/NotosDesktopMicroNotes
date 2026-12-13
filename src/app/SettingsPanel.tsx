import { invoke } from "@tauri-apps/api/core";
import { X } from "lucide-react";
import { TooltipButton } from "./TooltipButton";
import { useEffect, useRef, useState } from "react";

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const panel = dialog.current;
    if (panel && !panel.open) panel.showModal();

    let disposed = false;
    void invoke<boolean>("get_autostart").then(
      (value) => {
        if (!disposed) setEnabled(value);
      },
      () => {
        if (!disposed) setError("无法读取开机自启动状态。");
      },
    );
    return () => {
      disposed = true;
    };
  }, []);

  async function toggle() {
    if (enabled === null || busy) return;
    const next = !enabled;
    setBusy(true);
    setError("");
    try {
      const actual = await invoke<boolean>("set_autostart", { enabled: next });
      setEnabled(actual);
      if (actual !== next) setError("系统未应用开机自启动设置。");
    } catch {
      setError("无法更新开机自启动设置。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="settings-panel"
      aria-labelledby="settings-heading"
      onClose={onClose}
    >
      <header>
        <h2 id="settings-heading">设置</h2>
        <TooltipButton
          type="button"
          className="utility-button"
          aria-label="关闭设置"
          tooltip="关闭设置"
          onClick={() => dialog.current?.close()}
        >
          <X size={16} aria-hidden="true" />
        </TooltipButton>
      </header>
      <label className="settings-row">
        <span>开机自启动</span>
        <input
          type="checkbox"
          role="switch"
          checked={enabled === true}
          disabled={enabled === null || busy}
          onChange={() => void toggle()}
        />
      </label>
      {error && (
        <p className="composer-error" role="alert">
          {error}
        </p>
      )}
    </dialog>
  );
}
