import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { URL } from "node:url";

test("the built frontend evaluates its dependencies and reaches the mount point", async () => {
  const page = new URL("../dist/index.html", import.meta.url);
  const html = await readFile(page, "utf8");
  const script = html.match(
    /<script\b[^>]*type="module"[^>]*src="([^"]+)"/,
  )?.[1];
  assert.ok(script, "Built HTML must contain a module entry");

  // Stop at React's mount point so this verifies bundle startup without a WebView.
  const mountReached = new Error("Reached the React mount point");
  globalThis.document = {
    body: { style: {} },
    documentElement: { style: {} },
    createElement: () => ({ style: {}, relList: { supports: () => true } }),
    getElementById(id) {
      if (id === "root") throw mountReached;
      return null;
    },
  };
  try {
    await assert.rejects(
      import(new URL(script.replace(/^\//, ""), page).href),
      (error) => error === mountReached,
    );
  } finally {
    delete globalThis.document;
  }
});
