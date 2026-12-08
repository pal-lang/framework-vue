import { babelParse, parse, type SFCScriptBlock, type SFCTemplateBlock } from "@vue/compiler-sfc";
import type { NeededPlugins } from "@pal-lang/sdk";
import type { ComponentBinding, ComponentFormat, Position, SourceBlock } from "@pal-lang/sdk/lang";
import { positions } from "./positions.js";

/** The template engine that reads a `.vue` file's `<template>` block: this package's other plugin, reached through `needs`. */
const ENGINE = "tpl-engine/vue";

export const vue: ComponentFormat = {
  extensions: [".vue"],
  guide: "Vue `.vue` files use the same source language ID. PAL scans inline scripts and script setup.\nDraft mirrors `TodoList.vue` to `TodoList.vue.pal`. Refs can trace inline template bindings to\nexposed script symbols. Use decisions and inspect the template for coverage.\nRead by the Vue framework plugin, preinstalled. More: pal-cli docs framework/vue",
  blocks: vueScripts,
};

type Exposure = Pick<ComponentBinding, "name" | "declaration">;

/** Project inline scripts and resolve template names against each block's exposed bindings. */
function vueScripts(text: string, path: string, needed?: NeededPlugins): SourceBlock[] {
  const { descriptor, errors } = parse(text, { filename: path, sourceMap: false });
  const locate = positions(text);
  const bindings = errors.length ? [] : templateBindings(descriptor.template, text, path, needed);
  const blocks: SourceBlock[] = [];
  for (const block of [descriptor.script, descriptor.scriptSetup]) {
    if (!block || block.src !== undefined) continue;
    const lang = block.lang || "js";
    if (lang !== "js" && lang !== "ts" && lang !== "jsx" && lang !== "tsx") continue;
    let exposed = bindings;
    if (block !== descriptor.scriptSetup) {
      const options = descriptor.scriptSetup ? new Map<string, Exposure>() : optionsBindings(block, locate);
      exposed = bindings.flatMap((binding) => {
        const matches = [binding.name, ...(binding.aliases ?? [])].flatMap((name) => options.get(name) ?? []);
        if (matches.length !== 1) return [];
        const { aliases: _aliases, ...site } = binding;
        return [{ ...site, ...matches[0]! }];
      });
    }
    blocks.push({
      start: block.loc.start.offset, end: block.loc.end.offset, extension: `.${lang}`,
      ...(exposed.length ? { bindings: exposed } : {}),
    });
  }
  return blocks.sort((a, b) => a.start - b.start);
}

/** Literal options expose methods, computed methods, and explicitly registered local components. */
function optionsBindings(block: SFCScriptBlock, locate: (offset: number) => Position): Map<string, Exposure> {
  const exposed = new Map<string, Exposure>();
  try {
    const ast = babelParse(block.content, {
      sourceType: "module",
      plugins: [...(block.lang === "ts" || block.lang === "tsx" ? ["typescript" as const] : []),
        ...(block.lang === "jsx" || block.lang === "tsx" ? ["jsx" as const] : [])],
    });
    const exported = ast.program.body.find((node) => node.type === "ExportDefaultDeclaration");
    const declaration = exported?.declaration;
    const define = new Set(ast.program.body.flatMap((node) => node.type === "ImportDeclaration" && node.source.value === "vue"
      ? node.specifiers.flatMap((entry) => entry.type === "ImportSpecifier" && entry.imported.type === "Identifier" && entry.imported.name === "defineComponent" ? [entry.local.name] : [])
      : []));
    const candidate = declaration?.type === "CallExpression" && declaration.callee.type === "Identifier" && define.has(declaration.callee.name)
      ? declaration.arguments[0] : declaration;
    if (candidate?.type !== "ObjectExpression" || candidate.properties.some((entry) => entry.type === "SpreadElement" || entry.computed)) return exposed;
    const groups = candidate.properties;
    const names = new Set<string>();
    for (const group of groups) {
      if (group.type !== "ObjectProperty" || group.computed || group.key.type !== "Identifier" ||
          !["methods", "computed", "components"].includes(group.key.name) || group.value.type !== "ObjectExpression") continue;
      if (group.value.properties.some((item) => item.type === "SpreadElement" || item.computed)) continue;
      for (const item of group.value.properties) {
        if (item.type === "SpreadElement" || item.key.type !== "Identifier") continue;
        const name = item.key.name;
        if (names.has(name)) { exposed.delete(name); continue; }
        names.add(name);
        if (item.type === "ObjectMethod" && item.start != null) {
          exposed.set(name, { name, declaration: locate(block.loc.start.offset + item.start) });
        } else if (item.type === "ObjectProperty" && item.value.type === "Identifier") exposed.set(name, { name: item.value.name });
      }
    }
  } catch {
    // A partial script still produces script facts. Skip its template exposure.
  }
  return exposed;
}

/**
 * The uses the `<template>` block writes, read by the template engine this plugin needs (`tpl-engine/vue`), at the
 * file's lines and columns; none without it (`pal-cli` says what it lacks), for a template with `src` or in another
 * language. A `$` name in an event handler is an instance or plugin global (`$emit`, vue-i18n's `$t`, Nuxt's
 * `$config`), never the script's.
 */
function templateBindings(template: SFCTemplateBlock | null, file: string, path: string, needed: NeededPlugins | undefined): ComponentBinding[] {
  if (!template?.ast || template.src !== undefined || (template.lang && template.lang !== "html")) return [];
  const reader = needed?.regionReader(ENGINE) ?? null;
  if (reader === null) return [];
  return reader.read({ text: template.content, path, file, start: template.loc.start.offset })
    .filter((use) => !(use.kind === "event" && use.name.startsWith("$")))
    .map(({ name, aliases, label, kind, position }) => ({ name, ...(aliases ? { aliases } : {}), label, kind: kind ?? "event", position }));
}
