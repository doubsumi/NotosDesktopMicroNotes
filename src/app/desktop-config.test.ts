import { describe, expect, it } from "vitest";
import appConfig from "../../src-tauri/tauri.conf.json";
import capability from "../../src-tauri/capabilities/main.json";
import packageJson from "../../package.json";

describe("desktop configuration", () => {
  it("uses the same frontend and desktop release version", () => {
    expect(appConfig.version).toBe(packageJson.version);
  });

  it("configures a single resizable note with matching capability scope", () => {
    expect(appConfig.app.windows).toHaveLength(1);
    const [window] = appConfig.app.windows;
    expect(window).toMatchObject({ resizable: true, alwaysOnTop: true });
    expect(window.width).toBeGreaterThan(window.minWidth);
    expect(window.height).toBeGreaterThan(window.minHeight);
    expect(appConfig.app.security.capabilities).toEqual([
      capability.identifier,
    ]);
    expect(capability.windows).toEqual([window.label]);
    expect(capability.permissions).toEqual([]);
  });
});
