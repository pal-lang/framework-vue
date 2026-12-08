import assert from "node:assert/strict";
import { test } from "node:test";
import { adapters as made } from "../adapters.js";

// The template walk, through pal-cli's public path: the Vue framework plugin's format hands each `<template>` block to
// this engine, which it needs, and the uses come back at the file's lines and columns.
const adapters = await made();
const typescript = adapters.find(({ languageId }) => languageId === "typescript")!;
const scan = (path: string, text: string) => typescript.scan(path, new TextEncoder().encode(text), false);

test("Vue exposes interpolations, component tags, directives and loop sources without capturing locals", () => {
  const result = scan("App.vue", `<script setup lang="ts">
import ListItem from "./ListItem.vue";
const rows = [];
const event = "click";
const field = "title";
const title = "";
function render(value: unknown) { return value; }
</script>
<template>
  <list-item v-for="title in rows" :[field]="render(title)" @[event]="render(title)">
    {{ render(title) }}
  </list-item>
  <template #default="{ render }">{{ render(title) }}</template>
  <div v-if="title" v-model="title" />
  {{ rows.map(render => render(title)) }}
</template>`);
  assert.deepEqual(result.componentReferences?.map(({ binding }) => [binding.name, binding.kind, binding.position.line]), [
    ["ListItem", "binding", 10], ["rows", "binding", 10], ["field", "binding", 10],
    ["render", "binding", 10], ["event", "binding", 10], ["render", "event", 10],
    ["render", "binding", 11], ["title", "binding", 13], ["title", "binding", 14],
    ["title", "binding", 14], ["rows", "binding", 15], ["title", "binding", 15],
  ]);
});

test("Vue maps camel-case component imports and escaped directive identifiers to the written site", () => {
  const text = `<script setup lang="ts">
import { rowLabel } from "./row-label";
const total = 1;
const limit = 2;
</script>
<template><row-label v-if="total &lt; limit" /></template>`;
  const sites = scan("App.vue", text).componentReferences;
  assert.deepEqual(sites?.map(({ binding }) => [binding.name, binding.position.col]), [
    ["rowLabel", 12], ["total", 28], ["limit", 39],
  ]);
});
