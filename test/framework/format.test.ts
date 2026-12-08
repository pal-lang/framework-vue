import assert from "node:assert/strict";
import { test } from "node:test";
import type { NeededPlugins } from "@pal-lang/sdk";
import type { TemplateRegion, RegionUse } from "@pal-lang/sdk/tpl-engine";
import { vue } from "../../src/framework/vue.js";

// The framework's own part, with a stand-in for the engine it needs: which region it hands over, and what it keeps of the
// uses it gets back. The engine's reading of a template is tested with the engine.
const at = { line: 9, col: 3 };
function stand(uses: RegionUse[]): { needed: NeededPlugins; regions: TemplateRegion[] } {
  const regions: TemplateRegion[] = [];
  return { regions, needed: { has: (plugin) => plugin === "tpl-engine/vue", regionReader: (plugin) => (plugin === "tpl-engine/vue" ? { read: (region) => { regions.push(region); return uses; } } : null) } };
}

const SFC = '<script setup lang="ts">\nfunction save() {}\n</script>\n<template>\n  <a @click="save">x</a>\n</template>\n';

test("it hands the engine the <template> block's inner text, placed in the file, and asks for no other engine", () => {
  const { needed, regions } = stand([]);
  vue.blocks(SFC, "src/App.vue", needed);
  const start = SFC.indexOf("<template>") + "<template>".length;
  assert.deepEqual(regions, [{ text: SFC.slice(start, SFC.indexOf("</template>")), path: "src/App.vue", file: SFC, start }]);
});

test("of the engine's uses it keeps the script's: a $ name in an event handler is Vue's instance or a plugin's; a member is not kept", () => {
  const { needed } = stand([
    { name: "$emit", kind: "event", label: "@click", position: at },
    { name: "save", kind: "event", label: "@click", position: at },
    { name: "$route", kind: "binding", label: ":href", position: at },
    { name: "Panel", kind: "binding", label: "<Panel.Header>", position: at, member: "Header" },
    { name: "RowCard", aliases: ["rowCard"], kind: "binding", label: "<row-card>", position: at },
  ]);
  const [block] = vue.blocks(SFC, "src/App.vue", needed);
  assert.deepEqual(block?.bindings?.map((one) => JSON.stringify(one)), [
    { name: "save", label: "@click", kind: "event", position: at },
    { name: "$route", label: ":href", kind: "binding", position: at },
    { name: "Panel", label: "<Panel.Header>", kind: "binding", position: at },
    { name: "RowCard", aliases: ["rowCard"], label: "<row-card>", kind: "binding", position: at },
  ].map((one) => JSON.stringify(one)), "the same fields in the same order as the uses a format gives");
});

test("no template is read without the engine, for a template with src or in another language, or for a file that does not parse", () => {
  const uses: RegionUse[] = [{ name: "save", kind: "event", label: "@click", position: at }];
  assert.equal(vue.blocks(SFC, "src/App.vue")[0]?.bindings, undefined);
  assert.equal(vue.blocks(SFC, "src/App.vue", { has: () => false, regionReader: () => null })[0]?.bindings, undefined);
  for (const text of [
    SFC.replace("<template>", '<template lang="pug">'),
    SFC.replace("<template>\n  <a @click=\"save\">x</a>\n</template>", '<template src="./App.html"></template>'),
    `${SFC}<template><b/></template>\n`,
  ]) {
    const { needed, regions } = stand(uses);
    assert.equal(vue.blocks(text, "src/App.vue", needed)[0]?.bindings, undefined, text);
    assert.deepEqual(regions, [], text);
  }
});
