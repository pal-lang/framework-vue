import assert from "node:assert/strict";
import { test } from "node:test";
import spec from "../../src/tpl-engine/index.js";

// The engine alone: a template's text in, its uses out at offsets of that text. No script is read and no file's lines are
// counted; which code a name belongs to, and Vue's instance names, are the framework's.
const read = (text: string) => spec.readRegion!(text, "src/App.vue").bindings;
const at = (text: string) => read(text).map(({ name, kind, label, offset, aliases, member }) =>
  [name, kind, label, text.slice(offset, offset + name.length) === name ? "at name" : text.slice(offset, offset + 12), ...(aliases ? [aliases] : []), ...(member ? [member] : [])]);

test("the engine reads only regions: no extension, no scan, no queries, and a topic", () => {
  assert.equal(typeof spec.readRegion, "function");
  assert.deepEqual([spec.extensions, spec.scan, spec.queries], [undefined, undefined, undefined]);
  assert.match(spec.topic ?? "", /^# tpl-engine\/vue: /);
});

test("each use at the offset of its name in the region's text, in the order the template is walked", () => {
  const text = '\n  <list-item v-for="row in rows" :title="row.name" @click="open(row)">{{ total }}</list-item>\n';
  assert.deepEqual(read(text).map(({ name, offset }) => [name, offset]), [
    ["ListItem", text.indexOf("list-item")], ["rows", text.indexOf("rows")], ["open", text.indexOf("open")], ["total", text.indexOf("total")],
  ]);
  assert.deepEqual(at(text), [
    ["ListItem", "binding", "<list-item>", "list-item v-", ["listItem"]],
    ["rows", "binding", "v-for", "at name"],
    ["open", "event", "@click", "at name"],
    ["total", "binding", "interpolation", "at name"],
  ]);
});

test("the template's own names are no use: a v-for alias, a slot's props inside the slot, and v-on's $event", () => {
  assert.deepEqual(at('<li v-for="(row, i) in rows">{{ row }}{{ i }}</li><Card #default="{ item }">{{ item }}</Card><p>{{ item }}</p>'), [
    ["rows", "binding", "v-for", "at name"],
    ["Card", "binding", "<Card>", "at name"],
    // The one outside the slot.
    ["item", "binding", "interpolation", "at name"],
  ]);
  assert.deepEqual(at('<input @input="update($event)" />'), [["update", "event", "@input", "at name"]]);
});

test("a $ name is read as written: whether it is the script's is the framework's to say", () => {
  assert.deepEqual(at(`<a @click="$emit('done')" :href="$route.path">{{ $t('k') }}</a>`), [
    ["$emit", "event", "@click", "at name"], ["$route", "binding", ":href", "at name"], ["$t", "binding", "interpolation", "at name"],
  ]);
});

test("a dotted component tag reads a member of its name; <component :is> is no use of a tag", () => {
  assert.deepEqual(at('<Panel.Header /><component :is="view" />'), [
    ["Panel", "binding", "<Panel.Header>", "at name", "Header"], ["view", "binding", ":is", "at name"],
  ]);
});

test("an entity in a value: the name at the place it is written", () => {
  const text = '<p v-if="total &lt; limit">x</p>';
  assert.deepEqual(read(text).map(({ name, offset }) => [name, offset]), [["total", text.indexOf("total")], ["limit", text.indexOf("limit")]]);
});

test("a template that does not parse gives no use", () => {
  assert.deepEqual(read('<p :x="a b">{{ title }}</p>'), []);
  assert.deepEqual(read("<div><p>{{ title }}</div>"), []);
  assert.deepEqual(read(""), []);
});
