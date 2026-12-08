import assert from "node:assert/strict";
import { test } from "node:test";
import { adapters as made } from "../adapters.js";

const adapters = await made();
const typescript = adapters.find(({ languageId }) => languageId === "typescript")!;
const scan = (path: string, text: string) => typescript.scan(path, new TextEncoder().encode(text), false);

test("Vue scripts retain source coordinates and exclude template and style content", () => {
  const text = [
    '<template><div>{{ templateOnly() }}</div></template>',
    '<script lang="ts">export function clean(text: string) { return text.trim(); }</script>',
    '<script setup lang="ts">',
    'function save(text: string) {',
    '  // pal-intent: clean_input normalize before saving',
    '  return clean(text);',
    '}',
    '</script>',
    '<style>/* // pal-intent: bogus */</style>',
  ].join("\r\n");
  for (const adapter of adapters) {
    assert.deepEqual(adapter.fileExtensions, [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".vue"]);
    assert.deepEqual(adapter.moduleCandidates("api/client.vue"), ["api/client.vue"]);
    assert.equal(adapter.moduleCandidates("api/client").at(-1), "api/client.vue");
    const result = adapter.scan("TodoList.vue", new TextEncoder().encode(text), false);
    assert.deepEqual(result.symbols.map(({ id, range }) => [id, range.start.line]), [["clean", 2], ["save", 4]]);
    assert.equal(result.symbols[0]!.range.start.col, text.split("\r\n")[1]!.indexOf("export") + 1);
    assert.equal(result.symbols[0]!.params[0]!.type, "string");
    assert.deepEqual(result.markers.map(({ name, line, span }) => [name, line, span?.start.line]), [["clean_input", 5, 6]]);
    assert.ok(result.referenceSites.some(({ text, position }) => text === "clean" && position.line === 6));
    assert.ok(!result.referenceSites.some(({ text }) => text === "templateOnly"));
    const changed = adapter.scan("TodoList.vue", new TextEncoder().encode(text.replace("templateOnly", "changedTemplate")), false);
    assert.deepEqual(changed.lineHashes, result.lineHashes);
  }
});

test("Vue keeps script boundaries and skips external and unsupported scripts", () => {
  const adapter = adapters.find(({ languageId }) => languageId === "typescript")!;
  const scan = (path: string, text: string) => adapter.scan(path, new TextEncoder().encode(text), false);
  const both = scan("Both.vue", '<script>export const value = 1 // tail</script><script setup>function save() { return value; }</script>');
  assert.deepEqual(both.symbols.map(({ id }) => id), ["value", "save"]);
  assert.equal(scan("External.vue", '<script src="./logic.ts"></script>').symbols.length, 0);
  assert.equal(scan("Other.vue", '<script lang="coffee">function fake() {}</script>').symbols.length, 0);
  const inline = scan("Inline.vue", "<template>old</template><script>export const value = 1</script>");
  const moved = scan("Inline.vue", "<template>longer template</template><script>export const value = 1</script>");
  assert.notEqual(moved.symbols[0]!.range.start.col, inline.symbols[0]!.range.start.col);
  assert.deepEqual(moved.lineHashes, inline.lineHashes);
  assert.deepEqual(moved.spanHashes, inline.spanHashes);
});

test("changing a Vue event binding changes only the component refs projection", () => {
  const adapter = adapters.find(({ languageId }) => languageId === "typescript")!;
  const text = '<script setup>function save() {} function cancel() {}</script>\n<template><button @click="save" /></template>\n';
  const scan = (source: string) => adapter.scan("App.vue", new TextEncoder().encode(source), false);
  const { componentReferences: before, ...scriptBefore } = scan(text);
  const { componentReferences: after, ...scriptAfter } = scan(text.replace('@click="save"', '@click="cancel"'));
  assert.deepEqual(before?.map(({ target }) => target), [{ symbol: "save" }]);
  assert.deepEqual(after?.map(({ target }) => target), [{ symbol: "cancel" }]);
  assert.deepEqual(scriptAfter, scriptBefore);
});

test("Vue literal Options API exposes exact methods and explicit component aliases", () => {
  const result = scan("App.vue", `<script>
import ListItem from "./ListItem.vue";
import { defineComponent as define } from "vue";
function privateHelper() {}
export default define({
  components: { Row: ListItem },
  methods: { save() { privateHelper(); } },
  computed: { summary() { return "ready"; } },
});
</script>
<template><Row @click="save">{{ summary }}{{ privateHelper() }}</Row></template>`);
  assert.deepEqual(result.componentReferences?.map(({ binding, target }) => [
    binding.name, "symbol" in target ? target.symbol : target.imported.local,
  ]), [["ListItem", "ListItem"], ["save", "save"], ["summary", "summary"]]);
});

test("Vue template-only edits change reference evidence without changing script facts or fingerprints", () => {
  const text = `<script setup>
function save() {}
function archive() {}
</script>
<template><button @click="save">Save</button></template>`;
  const before = scan("App.vue", text);
  const after = scan("App.vue", text.replace('@click="save"', '@click="archive"'));
  assert.deepEqual(before.spanHashes, after.spanHashes);
  assert.deepEqual(before.lineHashes, after.lineHashes);
  assert.deepEqual(before.referenceSites, after.referenceSites);
  assert.deepEqual(before.componentReferences?.map(({ binding }) => binding.name), ["save"]);
  assert.deepEqual(after.componentReferences?.map(({ binding }) => binding.name), ["archive"]);
});
