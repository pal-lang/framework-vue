# tpl-engine/vue: what PAL reads in Vue templates

The Vue template engine reads Vue's template syntax in the regions the Vue framework plugin hands
it: the <template> block of a .vue file. It comes in the Vue package with framework/vue, which
needs it; both are preinstalled and on for every TypeScript and JavaScript source, with no line in
pal.toml. It walks no file as a template of its own, and no code renders its templates by name.

RIGHT   @click="save" in TodoList.vue: pal-cli refs src/TodoList.vue::save --up lists that use
WRONG   templates = ["vue"] on a source to have its .vue templates read: they are read without it

Read, in a template, as uses of a name from outside it, each at its line and column:

- interpolations ({{ total }}), directive values (:title, v-if, v-model) and a dynamic argument
  (:[field]), and a v-for's source, as bindings; v-on values (@click) as event handlers
- a component tag (<list-item>, <ListItem>) as a use of that name, in PascalCase, camelCase or as
  written; a dotted tag (<Panel.Header>) as a use of Panel
- HTML entities in a value (&lt;), with each name kept at the place it is written

The template's own names, which are no use: a v-for alias, a slot's props (#default="{ row }")
inside the slot, and $event in an event handler.

Which code a name belongs to is the framework's: framework/vue resolves it against the file's
<script setup> or its Options API, and leaves out a name that starts with $ in an event handler,
Vue's instance names ($emit, $router) and the like (pal-cli docs framework/vue).

Not read:

- a template that does not parse: none of its uses
- which component <component :is="current"> renders: current is a binding, the tag no use
