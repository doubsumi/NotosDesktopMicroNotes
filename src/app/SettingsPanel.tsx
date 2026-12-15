import { useText } from "./i18n";
import { invoke } from "@tauri-apps/api/core";
import { ChevronDown, X } from "lucide-react";
import { openWebLink } from "../features/tasks/taskApi";
import { TooltipButton } from "./TooltipButton";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { TaskMenu, type MenuPosition } from "../features/tasks/TaskMenu";
import { version } from "../../package.json";
import type { BackgroundSettings, Language } from "./useTheme";

export function SettingsPanel({
  onClose,
  language,
  onLanguageChange,
  background,
  onChooseBackground,
  onBackgroundOpacityChange,
  onRemoveBackground,
}: {
  onClose: () => void;
  language: Language;
  onLanguageChange: (language: Language) => Promise<void>;
  background: BackgroundSettings;
  onChooseBackground: (file: File) => Promise<void>;
  onBackgroundOpacityChange: (opacity: number) => Promise<void>;
  onRemoveBackground: () => Promise<void>;
}) {
  const t = useText();
  const dialog = useRef<HTMLDialogElement>(null);
  const languageButton = useRef<HTMLButtonElement>(null);
  const [menuPosition, setMenuPosition] = useState<MenuPosition | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [backgroundBusy, setBackgroundBusy] = useState(false);
  const [backgroundStatus, setBackgroundStatus] = useState("");
  const [selectedImage, setSelectedImage] = useState<{
    file: File;
    url: string;
  } | null>(null);
  const opacityRequest = useRef(0);

  const closeLanguageMenu = useCallback(() => {
    setMenuPosition(null);
    if (
      dialog.current?.contains(document.activeElement) &&
      document.activeElement?.closest('[role="menu"]')
    ) {
      languageButton.current?.focus({ preventScroll: true });
    }
  }, []);

  function toggleLanguageMenu() {
    const bounds = languageButton.current?.getBoundingClientRect();
    if (menuPosition) closeLanguageMenu();
    else if (bounds) setMenuPosition({ x: bounds.right, y: bounds.bottom + 5 });
  }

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

  useEffect(() => {
    const url = selectedImage?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [selectedImage]);

  function chooseBackground(file: File | undefined) {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setError(t("支持 PNG、JPEG、GIF 和 WebP，最大 15 MB。"));
      return;
    }
    setError("");
    setBackgroundStatus("");
    setSelectedImage({ file, url: URL.createObjectURL(file) });
  }

  async function saveAppearance(
    save: () => Promise<void>,
    progress: string,
    success: string,
  ) {
    opacityRequest.current += 1;
    setBackgroundBusy(true);
    setBackgroundStatus(progress);
    setError("");
    try {
      await save();
      setSelectedImage(null);
      setBackgroundStatus(success);
    } catch (error) {
      setBackgroundStatus("");
      setError(
        error === "invalid_background"
          ? t("支持 PNG、JPEG、GIF 和 WebP，最大 15 MB。")
          : t("无法保存背景图。"),
      );
    } finally {
      setBackgroundBusy(false);
    }
  }

  const previewUrl = selectedImage?.url ?? background.imageUrl;

  async function changeOpacity(opacity: number) {
    const request = ++opacityRequest.current;
    setError("");
    setBackgroundStatus(t("正在保存透明度…"));
    try {
      await onBackgroundOpacityChange(opacity);
      if (request === opacityRequest.current) {
        setBackgroundStatus(t("透明度已保存。"));
      }
    } catch {
      if (request === opacityRequest.current) {
        setBackgroundStatus("");
        setError(t("无法保存透明度。"));
      }
    }
  }

  return (
    <dialog
      ref={dialog}
      className="settings-panel"
      aria-labelledby="settings-heading"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) dialog.current?.close();
      }}
      onCancel={(event) => {
        if (menuPosition) {
          event.preventDefault();
          closeLanguageMenu();
        }
      }}
    >
      <div className="settings-scroll">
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
        <div className="settings-row">
          <span id="settings-language-label">{t("界面语言")}</span>
          <button
            ref={languageButton}
            type="button"
            className="settings-select settings-language"
            aria-labelledby="settings-language-label settings-language-value"
            aria-haspopup="menu"
            aria-expanded={menuPosition !== null}
            onClick={toggleLanguageMenu}
            onKeyDown={(event) => {
              if (
                !menuPosition &&
                (event.key === "ArrowDown" || event.key === "ArrowUp")
              ) {
                event.preventDefault();
                toggleLanguageMenu();
              }
            }}
          >
            <span id="settings-language-value">
              {language === "zh" ? "中文" : "English"}
            </span>
            <ChevronDown size={13} aria-hidden="true" />
          </button>
        </div>
        {menuPosition &&
          dialog.current &&
          createPortal(
            <TaskMenu
              position={menuPosition}
              anchor={languageButton.current ?? undefined}
              label={t("界面语言")}
              onClose={closeLanguageMenu}
              actions={(["zh", "en"] as const).map((value) => ({
                label: value === "zh" ? "中文" : "English",
                selected: value === language,
                run: () => {
                  if (value === language) return;
                  setError("");
                  void onLanguageChange(value).catch(() =>
                    setError(t("无法保存界面语言。")),
                  );
                },
              }))}
            />,
            dialog.current,
          )}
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
                chooseBackground(event.currentTarget.files?.[0]);
                event.currentTarget.value = "";
              }}
            />
          </label>
          {background.imageUrl && (
            <label className="settings-range-label">
              {t("透明度")} {Math.round(background.opacity * 100)}%
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={background.opacity}
                disabled={backgroundBusy}
                onChange={(event) => {
                  void changeOpacity(Number(event.currentTarget.value));
                }}
              />
            </label>
          )}
          {previewUrl && (
            <>
              <img className="background-preview" src={previewUrl} alt="" />
              <div className="background-actions">
                {background.imageUrl && (
                  <button
                    className="settings-select"
                    type="button"
                    disabled={backgroundBusy}
                    onClick={() =>
                      void saveAppearance(
                        onRemoveBackground,
                        t("正在移除背景图…"),
                        t("已移除背景图。"),
                      )
                    }
                  >
                    {t("移除背景图")}
                  </button>
                )}
                {selectedImage && (
                  <button
                    className="settings-select"
                    type="button"
                    disabled={backgroundBusy}
                    onClick={() =>
                      void saveAppearance(
                        () => onChooseBackground(selectedImage.file),
                        t("正在应用背景图…"),
                        t("已应用背景图。"),
                      )
                    }
                  >
                    {t("应用")}
                  </button>
                )}
              </div>
            </>
          )}
          <div className="background-status" role="status">
            {backgroundStatus}
          </div>
        </section>
        {error && (
          <p className="composer-error" role="alert">
            {error}
          </p>
        )}
        <footer className="settings-about" aria-labelledby="about-heading">
          <h3 id="about-heading">{t("关于")}</h3>
          <span>{t("作者")}：南黎之风</span>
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
          <span>
            {t("版本号")}：v{version}
          </span>
        </footer>
      </div>
    </dialog>
  );
}
