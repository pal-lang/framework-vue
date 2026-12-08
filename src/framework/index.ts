/**
 * The Vue framework plugin (framework contract 2): it reads `.vue` single-file components, and states no entries. Its
 * format is on for every TypeScript and JavaScript source, with no `frameworks` line: a `.vue` file is a code file of
 * the source, its inline scripts read as the language's code. Its `<template>` block is read by the template engine it
 * needs, `tpl-engine/vue` (this package's other plugin), through `pal-cli`'s region reader.
 */
import { readFileSync } from "node:fs";
import type { FrameworkSpec } from "@pal-lang/sdk/framework";
import { vue } from "./vue.js";

const spec: FrameworkSpec = {
  components: [vue],
  // Before React's reader (20) and Angular's (30), the order the TypeScript plugin listed them in when it held all three;
  // among plugins stating a format for one extension, the lower order keeps it.
  componentOrder: 10,
  topic: readFileSync(new URL("../../../docs/vue.md", import.meta.url), "utf8"),
};

export default spec;
