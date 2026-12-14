import { describe, expect, it } from "vitest";
import appConfig from "../../src-tauri/tauri.conf.json";
import capability from "../../src-tauri/capabilities/main.json";
import taskWindows from "../../src-tauri/capabilities/task-windows.json";
import packageJson from "../../package.json";

describe("desktop configuration", () => {
  it("uses the same frontend and desktop release version", () => {
    expect(appConfig.version).toBe(packageJson.version);
  });

  it("configures a single resizable note with matching capability scope", () => {
    expect(appConfig.app.windows).toHaveLength(1);
    const [window] = appConfig.app.windows;
    expect(window).toMatchObject({
      resizable: true,
      dragDropEnabled: false,
      alwaysOnTop: true,
      decorations: false,
      backgroundColor: "#ffffff",
      width: 360,
      height: 320,
    });
    expect(window.width).toBeGreaterThanOrEqual(window.minWidth);
    expect(window.height).toBeGreaterThanOrEqual(window.minHeight);
    expect(appConfig.app.security.capabilities).toEqual([
      capability.identifier,
      taskWindows.identifier,
    ]);
    expect(capability.windows).toEqual([window.label]);
    expect(capability.permissions).toEqual([
      "core:event:allow-listen",
      "core:event:allow-unlisten",
      "core:window:allow-close",
      "core:window:allow-internal-toggle-maximize",
      "core:window:allow-is-maximized",
      "core:window:allow-minimize",
      "core:window:allow-set-always-on-top",
      "core:window:allow-start-dragging",
      "core:window:allow-start-resize-dragging",
      "core:window:allow-toggle-maximize",
    ]);
    expect(taskWindows.windows).toEqual(["task-editor", "task-reader-*"]);
  });
});
