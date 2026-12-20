/// <reference path="./css-tree.d.ts" />
import { NoHydration, renderToString } from "@solidjs/web";
import type { JSX } from "@solidjs/web";

export type RenderOptions = {
  /** A compiled stylesheet, typically the app's Tailwind v4 build of its mail CSS (`import css from "./mail.css?inline"`
   * with `@import "tailwindcss/theme"` and `"tailwindcss/utilities"`). The classes in the mail are inlined into
   * `style` from it, rules a style attribute cannot hold (media queries, hover) stay in a `<style>` in the head. */
  css?: string;
};

/** A mail as an HTML document. A mail is never hydrated, so it carries no hydration keys or markers. */
export async function render(mail: () => JSX.Element, options: RenderOptions = {}): Promise<string> {
  let html = renderToString(() => <NoHydration>{mail()}</NoHydration>).replace(/<!--[$/!]-->/g, "");
  if (options.css) html = await inlineStyles(html, options.css);
  return `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">${splitCells(html)}`;
}

/** The text part of a mail: its visible text, one block per line, without the preview. */
export function toPlainText(html: string): string {
  return html
    .replace(/<div data-se-skip-text[^>]*>[\s\S]*?<\/div>/g, "")
    .replace(/<(style|title|head)[\s\S]*?<\/\1>/g, "")
    .replace(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (_, href: string, text: string) => `${text} (${href})`)
    .replace(/<\/(p|h[1-6]|tr|div|table)>|<br\s*\/?>|<hr[^>]*>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

type Declarations = Map<string, string>;

async function inlineStyles(html: string, stylesheet: string): Promise<string> {
  // The parser, walker and generator alone: the package root also loads its syntax data from JSON files, which a
  // compiled single binary does not carry.
  const [{ default: parse }, { default: walk }, { default: generate }] = await Promise.all([
    import("css-tree/parser"),
    import("css-tree/walker"),
    import("css-tree/generator"),
  ]);
  // Mail clients know neither custom properties nor oklch, so variables are resolved and colors lowered to rgb.
  const lowered = resolveVariables(stylesheet, { parse, walk, generate }).replace(OKLCH, (m) => oklchToRgb(m) ?? m);

  const used = new Set<string>();
  for (const [, list] of html.matchAll(/ class="([^"]*)"/g)) for (const name of list!.split(/\s+/)) if (name) used.add(name);
  const inline = new Map<string, Declarations>();
  const kept: string[] = [];
  walk(parse(lowered), {
    visit: "Rule",
    enter(rule) {
      const selector = generate(rule.prelude);
      const names = [...selector.matchAll(/\.((?:\\.|[\w-])+)/g)].map((m) => m[1]!.replace(/\\(.)/g, "$1"));
      // The theme's variables, universal defaults and classes this mail does not use stay out.
      if (!names.length || !names.every((n) => used.has(n))) return;
      const condition = this.atrule && this.atrule.name !== "layer" ? this.atrule : null;
      // A rule under @media or @supports, or with a pseudo class or combinator, cannot become a style attribute.
      if (condition || !/^\.((?:\\.|[\w-])+)$/.test(selector)) {
        kept.push(condition ? `@${condition.name} ${generate(condition.prelude!)}{${generate(rule)}}` : generate(rule));
        return;
      }
      const declarations = inline.get(names[0]!) ?? new Map<string, string>();
      walk(rule.block, {
        visit: "Declaration",
        enter(d) {
          if (d.property.startsWith("--")) return;
          for (const [p, v] of forMail(d.property, generate(d.value))) declarations.set(p, v + (d.important ? " !important" : ""));
        },
      });
      inline.set(names[0]!, declarations);
    },
  });

  let out = html.replace(/<([a-zA-Z][\w-]*)([^>]*?) class="([^"]*)"([^>]*)>/g, (_tag, tag: string, before: string, list: string, after: string) => {
    const names = list.split(/\s+/).filter(Boolean);
    const style = new Map<string, string>();
    const closing = /\s*\/\s*$/.test(after) ? " /" : "";
    const attrs = `${before}${after.replace(/\s*\/\s*$/, "")}`;
    const existing = /\sstyle="([^"]*)"/.exec(attrs)?.[1] ?? "";
    for (const part of existing.split(";")) {
      const at = part.indexOf(":");
      if (at > 0) style.set(part.slice(0, at).trim(), part.slice(at + 1).trim());
    }
    // In the stylesheet's order, which is the cascade's, after the component's own defaults.
    for (const [name, declarations] of inline) if (names.includes(name)) for (const [p, v] of declarations) style.set(p, v);
    const rest = names.filter((n) => !inline.has(n));
    const css = [...style].map(([p, v]) => `${p}:${v}`).join(";");
    const without = attrs.replace(/\sstyle="[^"]*"/, "");
    return `<${tag}${without}${rest.length ? ` class="${rest.join(" ")}"` : ""}${css ? ` style="${css.replace(/"/g, "'")}"` : ""}${closing}>`;
  });
  if (kept.length) {
    const sheet = `<style>${kept.join("\n")}</style>`;
    out = out.includes("</head>") ? out.replace("</head>", `${sheet}</head>`) : `${sheet}${out}`;
  }
  return out;
}

/** Root font size `rem` values are converted with, the browser default mail clients assume. */
const REM = 16;

/** A declaration as mail clients read it: logical sides as physical ones (Outlook and Gmail know no
 * `padding-inline`), `calc()` of plain numbers evaluated and `rem` as `px` (Outlook knows neither). */
function forMail(property: string, value: string): [string, string][] {
  const v = value
    .replace(/calc\(\s*([\d.]+)(rem|px|em|%)?\s*([*/])\s*([\d.]+)(rem|px|em|%)?\s*\)/g, (m, a: string, ua = "", op: string, b: string, ub = "") => {
      if (ua && ub) return m;
      const n = op === "*" ? parseFloat(a) * parseFloat(b) : parseFloat(a) / parseFloat(b);
      return `${+n.toFixed(4)}${ua || ub}`;
    })
    .replace(/(-?[\d.]+)rem\b/g, (_, n: string) => `${+(parseFloat(n) * REM).toFixed(2)}px`);
  const logical = /^(padding|margin)-(inline|block)$/.exec(property);
  if (!logical) return [[property, v]];
  const [start, end] = logical[2] === "inline" ? ["left", "right"] : ["top", "bottom"];
  const [first, second = first] = v.split(/\s+/);
  return [
    [`${logical[1]}-${start}`, first!],
    [`${logical[1]}-${end}`, second!],
  ];
}

type CssTree = { parse: typeof import("css-tree").parse; walk: typeof import("css-tree").walk; generate: typeof import("css-tree").generate };

/** Every `var()` replaced by its value: the rule's own custom properties first, then the theme's (`:root`,
 * `:host`), then `@property` initial values, then the fallback. A declaration left with an unknown one is dropped. */
function resolveVariables(css: string, { parse, walk, generate }: CssTree): string {
  const ast = parse(css);
  const globals = new Map<string, string>();
  walk(ast, {
    visit: "Atrule",
    enter(at) {
      if (at.name !== "property" || !at.prelude || !at.block) return;
      const name = generate(at.prelude).trim();
      walk(at.block, { visit: "Declaration", enter: (d) => (d.property === "initial-value" ? globals.set(name, generate(d.value).trim()) : undefined) });
    },
  });
  walk(ast, {
    visit: "Rule",
    enter(rule) {
      if (!/:root|:host/.test(generate(rule.prelude))) return;
      walk(rule.block, { visit: "Declaration", enter: (d) => (d.property.startsWith("--") ? globals.set(d.property, generate(d.value).trim()) : undefined) });
    },
  });
  walk(ast, {
    visit: "Rule",
    enter(rule) {
      const local = new Map(globals);
      walk(rule.block, { visit: "Declaration", enter: (d) => (d.property.startsWith("--") ? local.set(d.property, generate(d.value).trim()) : undefined) });
      walk(rule.block, {
        visit: "Declaration",
        enter(d, item, list) {
          if (d.property.startsWith("--")) return;
          const value = substitute(generate(d.value), local);
          if (value === null) list.remove(item);
          else d.value = { type: "Raw", value };
        },
      });
    },
  });
  return generate(ast);
}

const OKLCH = /oklch\(\s*([\d.]+%?)\s+([\d.]+)\s+([\d.]+)(?:deg)?\s*(?:\/\s*([\d.]+%?))?\s*\)/g;

/** `oklch(L C H [/ A])` as `rgb()` or `rgba()`, gamut clipped (CSS Color 4 conversion). */
function oklchToRgb(color: string): string | null {
  const m = new RegExp(OKLCH.source).exec(color);
  if (!m) return null;
  const pct = (v: string, scale: number) => (v.endsWith("%") ? (parseFloat(v) / 100) * scale : parseFloat(v));
  const l = pct(m[1]!, 1);
  const c = parseFloat(m[2]!);
  const h = (parseFloat(m[3]!) * Math.PI) / 180;
  const [a, b] = [c * Math.cos(h), c * Math.sin(h)];
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  const [r, g, bl] = linear.map((x) => {
    const v = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, v)) * 255);
  });
  const alpha = m[4] === undefined ? 1 : pct(m[4], 1);
  return alpha < 1 ? `rgba(${r}, ${g}, ${bl}, ${alpha})` : `rgb(${r}, ${g}, ${bl})`;
}

function substitute(value: string, vars: Map<string, string>, depth = 0): string | null {
  if (!value.includes("var(") || depth > 8) return value;
  let unknown = false;
  const next = value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\)[^()]*)*))?\)/g, (_, name: string, fallback?: string) => {
    const found = vars.get(name) ?? fallback?.trim();
    if (found === undefined || found === "initial") {
      unknown = true;
      return "";
    }
    return found;
  });
  return unknown ? null : substitute(next, vars, depth + 1);
}

/** Moves a marked table's padding (`padding`) or a body's everything but its background (`body`) onto its inner
 * cell, then drops the markers. */
function splitCells(html: string): string {
  return html
    .replace(
      /<(table|body)([^>]*?) data-se-split="(padding|body)"([^>]*?)>([\s\S]*?)<td data-se-cell(?:="")?([^>]*)>/g,
      (_m, tag: string, a: string, kind: string, b: string, between: string, cell: string) => {
        const attrs = `${a}${b}`;
        const style = /\sstyle="([^"]*)"/.exec(attrs)?.[1] ?? "";
        const parts = style.split(";").filter((p) => p.includes(":"));
        const moves = (p: string) => (kind === "padding" ? p.trim().startsWith("padding") : !p.trim().startsWith("background"));
        const keep = parts.filter((p) => !moves(p)).join(";");
        const move = parts.filter(moves).join(";");
        const outer = attrs.replace(/\sstyle="[^"]*"/, "") + (keep ? ` style="${keep}"` : "");
        const cellStyle = /\sstyle="([^"]*)"/.exec(cell)?.[1];
        const inner = cell.replace(/\sstyle="[^"]*"/, "") + (move || cellStyle ? ` style="${[cellStyle, move].filter(Boolean).join(";")}"` : "");
        return `<${tag}${outer}>${between}<td${inner}>`;
      },
    )
    .replace(/ data-se-[\w-]+(="[^"]*")?/g, "");
}
