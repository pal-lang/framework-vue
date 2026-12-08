import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { loadWorkspace } from "@pal-lang/cli";

// The framework and the template engine it needs, through pal-cli's public path: with the engine there, the template's
// event reaches the script's routine; without it, pal-cli says what the framework lacks (W004) and the file's script is
// still code. The engine named on a source by itself walks no file.
const APP = '<script setup lang="ts">\nfunction save(): number {\n  return 1;\n}\n</script>\n\n<template>\n  <button @click="save">Save</button>\n</template>\n';

function project(t: TestContext, options: { templates?: string; engineFolder?: "untrusted" | "empty" } = {}): string {
  const root = mkdtempSync(join(tmpdir(), "pal-vue-needs-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ["pal/web", "src"]) mkdirSync(join(root, dir), { recursive: true });
  writeFileSync(join(root, "pal.toml"), ["[[sources]]", 'alias = "web"', 'pal = "pal/web"', 'path = "src"', 'languages = ["typescript"]', ...(options.templates ? [options.templates] : []), ""].join("\n"));
  writeFileSync(join(root, "src/App.vue"), APP);
  const engine = join(root, ".pal/plugins/tpl-engine/vue");
  if (options.engineFolder) mkdirSync(engine, { recursive: true });
  if (options.engineFolder === "untrusted") {
    // A local engine of the same id, which this project has not trusted: it is used in place of the preinstalled one.
    writeFileSync(join(engine, "package.json"), JSON.stringify({ name: "my-vue-engine", version: "1.0.0", type: "module", main: "index.js",
      pal: { plugin: 1, kind: "tpl-engine", id: "vue", contract: 1, for: ["typescript", "javascript"] } }));
    writeFileSync(join(engine, "index.js"), "export default { readRegion: () => ({ bindings: [] }) };\n");
  }
  return root;
}

async function read(root: string) {
  const workspace = await loadWorkspace(root, { home: root });
  const adapter = workspace.adapters.get("web");
  assert.ok(adapter);
  const scan = adapter.scan("src/App.vue", new TextEncoder().encode(APP), false);
  return {
    warnings: workspace.diagnostics.map(({ code, message, file, line }) => [code, file, line, message]),
    symbols: scan.symbols.map(({ id }) => id),
    uses: (scan.componentReferences ?? []).map(({ binding, target }) => [binding.name, binding.kind, binding.label, binding.position.line, binding.position.col, "symbol" in target ? target.symbol : null]),
  };
}

const SAVE = [["save", "event", "@click", 8, 19, "save"]];

test("with the engine it needs, the template's event reaches the script's routine; nothing is said", async (t) => {
  assert.deepEqual(await read(project(t)), { warnings: [], symbols: ["save"], uses: SAVE });
});

test("without its engine the framework says what it lacks (W004) and reads the script still; no template use, nothing crashes", async (t) => {
  for (const [folder, why] of [
    ["untrusted", "is not trusted in this project; it works without it. Review it, then run pal-cli plugin trust tpl-engine vue."],
    ["empty", "cannot be loaded; it works without it. See pal-cli plugin show tpl-engine vue."],
  ] as const) {
    await t.test(folder, async (t) => {
      assert.deepEqual(await read(project(t, { engineFolder: folder })), {
        warnings: [["W004", "pal.toml", 5, `A plugin the source uses needs a plugin that is not there. \`@pal-lang/framework-vue@0.1.2\` (framework/vue) needs tpl-engine/vue, which ${why}`]],
        symbols: ["save"],
        uses: [],
      });
    });
  }
});

test("the engine named on a source by itself: it walks no file, and the framework reads the template through it as before", async (t) => {
  assert.deepEqual(await read(project(t, { templates: 'templates = ["vue"]' })), { warnings: [], symbols: ["save"], uses: SAVE });
});
