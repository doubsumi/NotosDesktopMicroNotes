import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useLayoutEffect, useState } from "react";

export type Theme = "day" | "night";

export function useTheme() {
  const [theme, setTheme] = useState<Theme>("day");
  const [pending, setPending] = useState(true);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    let disposed = false;
    let receivedUpdate = false;
    const subscription = listen<Theme>("theme-changed", ({ payload }) => {
      if (disposed) return;
      receivedUpdate = true;
      setTheme(payload);
    });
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
    return () => {
      disposed = true;
      void subscription.then((unlisten) => unlisten()).catch(() => {});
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

  return { theme, pending, toggleTheme };
}
