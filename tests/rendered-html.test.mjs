import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const developmentPreviewMeta =
  /<meta(?=[^>]*\bname=["']codex-preview["'])(?=[^>]*\bcontent=["']development["'])[^>]*>/i;

test("renders development preview metadata", async () => {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  const response = await worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );

  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("content-type") ?? "",
    /^text\/html\b/i,
  );
  assert.match(await response.text(), developmentPreviewMeta);
});

test("keeps the Three.js runtime out of server page initialization", async () => {
  const testDirectory = dirname(fileURLToPath(import.meta.url));
  const assetsDirectory = join(testDirectory, "..", "dist", "server", "ssr", "assets");
  const pageAssets = (await readdir(assetsDirectory)).filter((name) => /^page-.*\.js$/.test(name));

  assert.ok(pageAssets.length > 0, "expected at least one built server page asset");
  for (const asset of pageAssets) {
    const source = await readFile(join(assetsDirectory, asset), "utf8");
    assert.doesNotMatch(source, /class LoadingManager|new LoadingManager/);
    assert.doesNotMatch(source, /function wasmTwips|wasmTwips\(/, "solver WASM must stay inside the browser worker");
  }
});
