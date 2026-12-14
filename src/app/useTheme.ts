import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useLayoutEffect, useState } from "react";
import type { Language } from "./i18n";
export type { Language } from "./i18n";

export type Theme = "day" | "night";
export interface BackgroundSettings {
  dataUrl: string | null;
  opacity: number;
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>("day");
  const [language, setLanguage] = useState<Language>("zh");
  const [background, setBackground] = useState<BackgroundSettings>({
    dataUrl: null,
    opacity: 1,
  });
  const [pending, setPending] = useState(true);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useLayoutEffect(() => {
    document.documentElement.lang = language === "en" ? "en" : "zh-CN";
    document.title =
      language === "en" ? "NotosDesktopMicroNotes" : "南风备忘录";
    document.documentElement.toggleAttribute(
      "data-has-background",
      Boolean(background.dataUrl),
    );
    document.documentElement.style.setProperty(
      "--background-image",
      background.dataUrl ? `url("${background.dataUrl}")` : "none",
    );
    document.documentElement.style.setProperty(
      "--background-opacity",
      String(background.opacity),
    );
  }, [language, background]);

  useEffect(() => {
    let disposed = false;
    let receivedUpdate = false;
    const subscription = listen<Theme>("theme-changed", ({ payload }) => {
      if (disposed) return;
      receivedUpdate = true;
      setTheme(payload);
    });
    const languageSubscription = listen<Language>(
      "language-changed",
      ({ payload }) => setLanguage(payload),
    );
    const backgroundSubscription = listen<BackgroundSettings>(
      "background-changed",
      ({ payload }) => setBackground(payload),
    );
    void subscription
      .catch(() => {})
      .then(() => invoke<Theme>("get_theme"))
      .then(
        (value) => {
          if (!disposed && !receivedUpdate) setTheme(value);
        },
        () => {},
      )
      .finally(() => {
        if (!disposed) setPending(false);
      });
    void invoke<Language>("get_language")
      .then(setLanguage)
      .catch(() => {});
    void invoke<BackgroundSettings>("get_background")
      .then(setBackground)
      .catch(() => {});
    return () => {
      disposed = true;
      void subscription.then((unlisten) => unlisten()).catch(() => {});
      void languageSubscription.then((unlisten) => unlisten()).catch(() => {});
      void backgroundSubscription
        .then((unlisten) => unlisten())
        .catch(() => {});
    };
  }, []);

  async function toggleTheme() {
    if (pending) return;
    const next = theme === "day" ? "night" : "day";
    setPending(true);
    try {
      await invoke("set_theme", { theme: next });
      setTheme(next);
    } finally {
      setPending(false);
    }
  }

  async function changeLanguage(next: Language) {
    await invoke("set_language", { language: next });
    setLanguage(next);
  }

  async function saveBackground(next: BackgroundSettings) {
    const saved = await invoke<BackgroundSettings>("set_background", {
      dataUrl: next.dataUrl,
      opacity: next.opacity,
    });
    setBackground(saved);
  }

  return {
    theme,
    language,
    background,
    pending,
    toggleTheme,
    changeLanguage,
    saveBackground,
  };
}
