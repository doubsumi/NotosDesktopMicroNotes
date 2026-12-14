import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useLayoutEffect, useState } from "react";
import type { Language } from "./i18n";
export type { Language } from "./i18n";

export type Theme = "day" | "night";
export interface BackgroundSettings {
  imageUrl: string | null;
  opacity: number;
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>("day");
  const [language, setLanguage] = useState<Language>("zh");
  const [background, setBackground] = useState<BackgroundSettings>({
    imageUrl: null,
    opacity: 1,
  });
  const [pending, setPending] = useState(true);
  const [previewOpacity, setPreviewOpacity] = useState<number | null>(null);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useLayoutEffect(() => {
    document.documentElement.lang = language === "en" ? "en" : "zh-CN";
    document.title =
      language === "en" ? "NotosDesktopMicroNotes" : "南风备忘录";
  }, [language]);

  useLayoutEffect(() => {
    document.documentElement.style.setProperty(
      "--background-opacity",
      String(background.imageUrl ? (previewOpacity ?? background.opacity) : 0),
    );
  }, [background.imageUrl, background.opacity, previewOpacity]);

  useEffect(() => {
    const url = background.imageUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [background.imageUrl]);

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
    void (async () => {
      const settings = await invoke<{ mime: string | null; opacity: number }>(
        "get_background",
      );
      if (!settings.mime || disposed) return;
      const result = await invoke<ArrayBuffer | number[]>(
        "get_background_image",
      );
      const bytes = Array.isArray(result) ? new Uint8Array(result) : result;
      if (!disposed && bytes.byteLength) {
        const imageUrl = URL.createObjectURL(
          new Blob([bytes], { type: settings.mime }),
        );
        setBackground({ imageUrl, opacity: settings.opacity });
      }
    })().catch(() => {});
    return () => {
      disposed = true;
      void subscription.then((unlisten) => unlisten()).catch(() => {});
      void languageSubscription.then((unlisten) => unlisten()).catch(() => {});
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

  async function chooseBackground(file: File) {
    const bytes = await file.arrayBuffer();
    const mime = await invoke<string>("set_background_image", bytes);
    const imageUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
    setBackground((current) => ({ ...current, imageUrl }));
  }

  async function saveBackgroundOpacity(opacity: number) {
    await invoke("set_background_opacity", { opacity });
    setBackground((current) => ({ ...current, opacity }));
  }

  async function removeBackground() {
    await invoke("remove_background");
    setBackground({ imageUrl: null, opacity: 1 });
  }

  return {
    theme,
    language,
    background,
    pending,
    toggleTheme,
    changeLanguage,
    chooseBackground,
    saveBackgroundOpacity,
    removeBackground,
    setPreviewOpacity,
  };
}
