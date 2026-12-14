import { useText } from "./i18n";
import { invoke } from "@tauri-apps/api/core";
import { X } from "lucide-react";
import { openWebLink } from "../features/tasks/taskApi";
import { TooltipButton } from "./TooltipButton";
import { useEffect, useRef, useState } from "react";
import type { BackgroundSettings, Language } from "./useTheme";

export function SettingsPanel({
  onClose,
  language,
  onLanguageChange,
  background,
  onChooseBackground,
  onBackgroundOpacityChange,
  onPreviewOpacity,
  onRemoveBackground,
}: {
  onClose: () => void;
  language: Language;
  onLanguageChange: (language: Language) => Promise<void>;
  background: BackgroundSettings;
  onChooseBackground: (file: File) => Promise<void>;
  onBackgroundOpacityChange: (opacity: number) => Promise<void>;
  onPreviewOpacity: (opacity: number) => void;
  onRemoveBackground: () => Promise<void>;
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
    if (file.size > 15 * 1024 * 1024) {
      setError(t("支持 PNG、JPEG、GIF 和 WebP，最大 15 MB。"));
      return;
    }
    await saveAppearance(() => onChooseBackground(file));
  }

  async function saveAppearance(save: () => Promise<void>) {
    setBackgroundBusy(true);
    setError("");
    try {
      await save();
    } catch (error) {
      setError(
        error === "invalid_background"
          ? t("支持 PNG、JPEG、GIF 和 WebP，最大 15 MB。")
          : t("无法保存背景图。"),
      );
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
        {background.imageUrl && (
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
                onChange={(event) => {
                  const value = Number(event.currentTarget.value);
                  setOpacity(value);
                  onPreviewOpacity(value);
                }}
              />
            </label>
            <img
              className="background-preview"
              src={background.imageUrl}
              alt=""
            />
            <div className="background-actions">
              <button
                className="settings-select"
                type="button"
                disabled={backgroundBusy}
                onClick={() => void saveAppearance(onRemoveBackground)}
              >
                {t("移除背景图")}
              </button>
              <button
                className="settings-select"
                type="button"
                disabled={backgroundBusy || opacity === background.opacity}
                onClick={() =>
                  void saveAppearance(() => onBackgroundOpacityChange(opacity))
                }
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
      <footer className="settings-about" aria-labelledby="about-heading">
        <h3 id="about-heading">{t("关于")}</h3>
        <span>南黎之风</span>
        <button
          type="button"
          className="markdown-link"
          onClick={() =>
            void openWebLink("https://notos.space").catch(() =>
              setError(t("无法打开链接。")),
            )
          }
        >
          https://notos.space
        </button>
      </footer>
    </dialog>
  );
}
