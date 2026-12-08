# framework/vue: what PAL reads of Vue single-file components

The Vue plugin reads .vue files: their inline scripts are code of the source, and the names their
templates use count as uses in refs, context and survey. It is preinstalled and on for every
TypeScript and JavaScript source, with no frameworks line: it states no entries, and a source that
names it gains none. Its templates are read by the Vue template engine, which comes with it and
which it needs (pal-cli docs tpl-engine/vue).

RIGHT   @click="save" in TodoList.vue: pal-cli refs src/TodoList.vue::save --up lists that use
WRONG   frameworks = ["vue"] on a source to have its .vue files read: they are read without it

Read, in a .vue file:

- each inline <script> and <script setup> written in js, ts, jsx or tsx (js when no lang is
  given), at its place in the file, as the language's code: its symbols, calls and markers; the
  file's PAL mirror is TodoList.vue.pal
- in an HTML template, through tpl-engine/vue: interpolations, directive values (:title, v-if,
  v-model, a dynamic argument :[field]) and a v-for's source as bindings; v-on values (@click) as
  event handlers
- a component tag (<list-item>, <ListItem>) as a use of the import or symbol of that name, in
  PascalCase, camelCase or as written
- what a name is: with <script setup>, a name that block declares or imports at its top level;
  with the Options API only (export default {...} or defineComponent({...}) imported from vue),
  a key of its literal methods, computed or components (Row: ListItem names ListItem)
- what shadows a name: a v-for alias, a slot's props (#default="{ row }") and $event, which the
  engine leaves out, and in an event handler any name that starts with $, Vue's instance names
  ($emit, $router and the like)
- an event handler that names nothing its script defines or imports: status names it

Not read:

- <script src="...">, a script in another language (lang="coffee"), styles, and a template with
  src or in another language (lang="pug")
- the template of a file that does not parse (its scripts still are)
- what the Options API exposes otherwise (data, props, inject, setup's return), and any key of an
  object, or of its methods, computed or components, that holds a spread or a key in brackets
- components registered globally or imported automatically, and <component :is>
- any template, when tpl-engine/vue is a local plugin that is not trusted or cannot be loaded: the
  scripts still are, and status names the missing engine (W004)
