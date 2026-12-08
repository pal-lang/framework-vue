import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadWorkspace, type LanguageAdapter } from "@pal-lang/cli";

/**
 * The TypeScript and JavaScript adapters as pal-cli builds them for a project with no `frameworks` line: the
 * preinstalled TypeScript plugin, with the component formats and readers of the preinstalled framework plugins after
 * its own. This plugin is one of them (pal-cli's dependency on this package), so its `.vue` format is on.
 */
export async function adapters(): Promise<LanguageAdapter[]> {
  const root = mkdtempSync(join(tmpdir(), "pal-vue-"));
  try {
    for (const dir of ["pal", "web", "js"]) mkdirSync(join(root, dir));
    writeFileSync(join(root, "pal.toml"), [
      '[[sources]]', 'alias = "web"', 'pal = "pal/web"', 'path = "web"', 'languages = ["typescript"]', "",
      '[[sources]]', 'alias = "js"', 'pal = "pal/js"', 'path = "js"', 'languages = ["javascript"]', "",
    ].join("\n"));
    const workspace = await loadWorkspace(root, { home: root });
    return ["web", "js"].map((alias) => {
      const adapter = workspace.adapters.get(alias);
      if (!adapter) throw new Error(`no adapter for @${alias}`);
      return adapter;
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
