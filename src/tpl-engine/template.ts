/**
 * Vue's template syntax, read from a region's text alone: the names a template uses from outside it, at offsets of the
 * text. Interpolations, directive values and dynamic arguments are bindings, `v-on` values events, a component tag a
 * use of its name in PascalCase, camelCase or as written; a `v-for` alias, a slot's props and `v-on`'s own `$event`
 * are the template's own names. Which code a name belongs to is the framework's: this reads no script.
 */
import { extractIdentifiers, parse, walkIdentifiers } from "@vue/compiler-dom";
import { DecodingMode, EntityDecoder, htmlDecodeTree } from "entities/decode";
import type { RegionBinding, RegionScan } from "@pal-lang/sdk/tpl-engine";

type TemplateChild = ReturnType<typeof parse>["children"][number];
type Element = Extract<TemplateChild, { props: unknown }>;
type Directive = Extract<Element["props"][number], { exp: unknown }>;
type Expression = NonNullable<Directive["exp"]>;
const IDENTIFIER = /^[$_\p{ID_Start}][$‌‍\p{ID_Continue}]*$/u;
/** The name `v-on` gives its handler's argument: the template's own. */
const ON_SCOPE = ["$event"];

/**
 * Reads a template's text with Vue's template parser (an HTML template, as the inside of a `<template>` block): every
 * use, in the order the template is walked. A template that does not parse gives none.
 */
export function readRegion(text: string, _path: string): RegionScan {
  const errors: unknown[] = [];
  const root = parse(text, { prefixIdentifiers: true, onError: (error) => { errors.push(error); } });
  return { bindings: errors.length ? [] : templateUses(root.children) };
}

function templateUses(children: readonly TemplateChild[]): RegionBinding[] {
  const found: RegionBinding[] = [];
  function emit(expression: Expression | undefined, scope: ReadonlySet<string>, label: string, kind: "event" | "binding" = "binding"): void {
    if (!expression || !("content" in expression) || expression.ast === false) return;
    const raw = expression.loc.source;
    const direct = raw.indexOf(expression.content);
    const decoded = direct < 0 && raw.includes("&") ? decodeLocations(raw, label === "interpolation") : null;
    const offset = decoded ? decoded.text.indexOf(expression.content) : direct;
    if (offset < 0) return;
    const add = (name: string, at: number): void => {
      const written = decoded ? decoded.offsets[offset + at] : offset + at;
      if (!scope.has(name) && written !== undefined) found.push({ name, label, kind, offset: expression.loc.start.offset + written });
    };
    if (expression.ast) {
      // Vue wraps both expression and event statement source with one leading character.
      walkIdentifiers(expression.ast, (id) => {
        if (id.start != null && id.start > 0) add(id.name, id.start - 1);
      });
    } else if (IDENTIFIER.test(expression.content.trim())) add(expression.content.trim(), expression.content.search(/\S/));
  }
  function visit(node: TemplateChild, enclosing: ReadonlySet<string>): void {
    if ("content" in node && typeof node.content === "object" && "loc" in node.content) {
      emit(node.content as Expression, enclosing, "interpolation");
      return;
    }
    if (!("props" in node)) return;
    const directives = node.props.filter((prop): prop is Directive => "exp" in prop);
    const scope = new Set(enclosing);
    const slotScope = new Set<string>();
    for (const directive of directives) {
      const loop = directive.forParseResult;
      if (directive.name === "for" && !loop) return;
      const expressions = directive.name === "slot" ? [directive.exp] : loop ? [loop.value, loop.key, loop.index] : [];
      for (const expression of expressions) {
        if (!expression) continue;
        const names = patternNames(expression);
        if (!names) return;
        const locals = directive.name === "slot" ? slotScope : scope;
        for (const name of names) locals.add(name);
      }
    }
    // A component tag (Vue's parser tells it from an HTML element), but not the built-in `<component :is>`: its name as
    // Vue resolves it, in PascalCase, camelCase or as written; a dotted tag (`<Panel.Header>`) reads a member.
    if (node.tagType === 1 && node.tag !== "component") {
      const [head, member] = node.tag.split(".") as [string, string | undefined];
      const camel = head.replace(/-(\w)/g, (_, char: string) => char.toUpperCase());
      const pascal = camel.charAt(0).toUpperCase() + camel.slice(1);
      const [name, ...aliases] = [...new Set([pascal, camel, head])].filter((item) => IDENTIFIER.test(item));
      if (name && ![name, ...aliases].some((item) => scope.has(item))) {
        found.push({ name, ...(aliases.length ? { aliases } : {}), label: "<" + node.tag + ">", kind: "binding", ...(member ? { member } : {}), offset: node.loc.start.offset + 1 });
      }
    }
    for (const directive of directives) {
      const { arg, exp, name } = directive;
      const label = directive.rawName ?? `v-${name}`;
      if (arg && "isStatic" in arg && !arg.isStatic) emit(arg, scope, label);
      if (name === "slot") continue;
      if (name === "for") { emit(directive.forParseResult?.source, enclosing, label); continue; }
      if (name === "on") emit(exp, new Set([...scope, ...ON_SCOPE]), label, "event");
      else emit(exp, name === "if" || name === "else-if" ? enclosing : scope, label);
    }
    const childScope = slotScope.size ? new Set([...scope, ...slotScope]) : scope;
    for (const child of node.children) visit(child, childScope);
  }
  for (const child of children) visit(child, new Set());
  return found;
}

function patternNames(expression: Expression): string[] | null {
  if (!("content" in expression) || expression.ast === false) return null;
  if (IDENTIFIER.test(expression.content)) return [expression.content];
  const ast = expression.ast;
  return ast && ast.type === "ArrowFunctionExpression"
    ? ast.params.flatMap((param) => extractIdentifiers(param).map(({ name }) => name))
    : null;
}

/** Vue parses decoded expressions. Retain the original UTF-16 location of each character. */
function decodeLocations(raw: string, interpolation: boolean): { text: string; offsets: number[] } {
  let text = "";
  const offsets: number[] = [];
  let cursor = 0;
  const append = (value: string): void => {
    text += value;
    for (let i = 0; i < value.length; i++) offsets.push(cursor);
  };
  const decoder = new EntityDecoder(htmlDecodeTree, (point) => append(String.fromCodePoint(point)));
  while (cursor < raw.length) {
    if (raw[cursor] === "&") {
      decoder.startEntity(interpolation ? DecodingMode.Legacy : DecodingMode.Attribute);
      const written = decoder.write(raw, cursor + 1);
      const length = written < 0 ? decoder.end() : written;
      if (length > 0) {
        cursor += length;
        continue;
      }
    }
    append(raw[cursor]!);
    cursor++;
  }
  return { text, offsets };
}
