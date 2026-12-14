import { useText } from "./i18n";
import { invoke } from "@tauri-apps/api/core";
import { X } from "lucide-react";
import { TooltipButton } from "./TooltipButton";
import { useEffect, useRef, useState } from "react";
import type { BackgroundSettings, Language } from "./useTheme";

export function SettingsPanel({
  onClose,
  language,
  onLanguageChange,
  background,
  onBackgroundChange,
}: {
  onClose: () => void;
  language: Language;
  onLanguageChange: (language: Language) => Promise<void>;
  background: BackgroundSettings;
  onBackgroundChange: (background: BackgroundSettings) => Promise<void>;
}) {
  const t = useText();
  const dialog = useRef<HTMLDialogElement>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [backgroundBusy, setBackgroundBusy] = useState(false);
  const [opacity, setOpacity] = useState(background.opacity);

  useEffect(() => {
    const panel = dialog.current;
    if (panel && !panel.open) panel.showModal();

    let disposed = false;
    void invoke<boolean>("get_autostart").then(
      (value) => {
        if (!disposed) setEnabled(value);
      },
      () => {
        if (!disposed) setError(t("无法读取开机自启动状态。"));
      },
    );
    return () => {
      disposed = true;
    };
  }, [t]);

  useEffect(() => {
    setOpacity(background.opacity);
  }, [background.opacity]);

  async function toggle() {
    if (enabled === null || busy) return;
    const next = !enabled;
    setBusy(true);
    setError("");
    try {
      const actual = await invoke<boolean>("set_autostart", { enabled: next });
      setEnabled(actual);
      if (actual !== next) setError(t("系统未应用开机自启动设置。"));
    } catch {
      setError(t("无法更新开机自启动设置。"));
    } finally {
      setBusy(false);
    }
  }

  async function chooseBackground(file: File | undefined) {
    if (!file) return;
    if (
      !["image/png", "image/jpeg", "image/gif", "image/webp"].includes(
        file.type,
      ) ||
      file.size > 15 * 1024 * 1024
    ) {
      setError(t("支持 PNG、JPEG、GIF 和 WebP，最大 15 MB。"));
      return;
    }
    setBackgroundBusy(true);
    setError("");
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(reader.error);
        reader.onload = () => resolve(String(reader.result));
        reader.readAsDataURL(file);
      });
      await onBackgroundChange({ ...background, dataUrl });
    } catch {
      setError(t("无法保存背景图。"));
    } finally {
      setBackgroundBusy(false);
    }
  }

  async function saveAppearance(next: BackgroundSettings) {
    setBackgroundBusy(true);
    setError("");
    try {
      await onBackgroundChange(next);
    } catch {
      setError(t("无法保存背景图。"));
    } finally {
      setBackgroundBusy(false);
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
        <h2 id="settings-heading">{t("设置")}</h2>
        <TooltipButton
          type="button"
          className="utility-button"
          aria-label={t("关闭设置")}
          tooltip={t("关闭设置")}
          onClick={() => dialog.current?.close()}
        >
          <X size={16} aria-hidden="true" />
        </TooltipButton>
      </header>
      <label className="settings-row">
        <span>{t("开机自启动")}</span>
        <input
          type="checkbox"
          role="switch"
          checked={enabled === true}
          disabled={enabled === null || busy}
          onChange={() => void toggle()}
        />
      </label>
      <label className="settings-row">
        <span>{t("界面语言")}</span>
        <select
          className="settings-select"
          value={language}
          onChange={(event) =>
            void onLanguageChange(
              event.currentTarget.value === "en" ? "en" : "zh",
            ).catch(() => setError(t("无法保存界面语言。")))
          }
        >
          <option value="zh">中文</option>
          <option value="en">English</option>
        </select>
      </label>
      <section
        className="settings-row settings-column"
        aria-label={t("背景图")}
      >
        <label className="settings-select settings-file">
          {t("选择图片")}
          <input
            type="file"
            aria-label={t("背景图")}
            accept="image/png,image/jpeg,image/gif,image/webp"
            disabled={backgroundBusy}
            onChange={(event) => {
              void chooseBackground(event.currentTarget.files?.[0]);
              event.currentTarget.value = "";
            }}
          />
        </label>
        {background.dataUrl && (
          <>
            <label className="settings-range-label">
              {t("透明度")} {Math.round(opacity * 100)}%
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={opacity}
                disabled={backgroundBusy}
                onChange={(event) =>
                  setOpacity(Number(event.currentTarget.value))
                }
              />
            </label>
            <div
              className="background-preview"
              style={{
                backgroundImage: `url("${background.dataUrl}")`,
                opacity,
              }}
              aria-hidden="true"
            />
            <div className="background-actions">
              <button
                className="settings-select"
                type="button"
                disabled={backgroundBusy}
                onClick={() =>
                  void saveAppearance({ dataUrl: null, opacity: 1 })
                }
              >
                {t("移除背景图")}
              </button>
              <button
                className="settings-select"
                type="button"
                disabled={backgroundBusy || opacity === background.opacity}
                onClick={() => void saveAppearance({ ...background, opacity })}
              >
                {t("应用")}
              </button>
            </div>
          </>
        )}
      </section>
      {error && (
        <p className="composer-error" role="alert">
          {error}
        </p>
      )}
    </dialog>
  );
}
