import { Dynamic, type JSX } from "@solidjs/web";
import { omit } from "solid-js";

// Ported from React Email (MIT, github.com/resend/react-email): the same components, props and markup, for Solid 2.
// Styles come from Tailwind classes that `render` inlines, or from `style` objects in Solid's kebab-case form.

type Props<T extends keyof JSX.IntrinsicElements> = JSX.IntrinsicElements[T];

/** Attributes every layout table carries, so mail clients treat it as layout, not data. Solid's JSX types leave
 * out these legacy attributes that mail clients still read. */
const LAYOUT: Record<string, string | number> = { align: "center", width: "100%", border: 0, cellpadding: 0, cellspacing: 0, role: "presentation" };

export function Html(props: Props<"html">) {
  return <html lang="en" dir="ltr" {...props} />;
}

export function Head(props: Props<"head">) {
  return (
    <head {...omit(props, "children")}>
      <meta content="text/html; charset=UTF-8" http-equiv="content-type" />
      <meta name="x-apple-disable-message-reformatting" />
      {props.children}
    </head>
  );
}

/** Yahoo and AOL drop the body's styles while turning it into a div, so they go on an inner cell too
 * (react-email#662). `render` keeps only the background on the body itself. */
export function Body(props: Props<"body">) {
  return (
    <body lang="en" dir="ltr" data-se-split="body" {...props}>
      <table {...LAYOUT}>
        <tbody>
          <tr>
            <td data-se-cell="">{props.children}</td>
          </tr>
        </tbody>
      </table>
    </body>
  );
}

/** Centered column of at most 600 px. Padding moves to the inner cell, which Outlook and Klaviyo respect. */
export function Container(props: Props<"table">) {
  return (
    <table
      {...LAYOUT}
      {...omit(props, "children", "style")}
      data-se-split="padding"
      style={css({"max-width": "37.5em"}, props.style)}
    >
      <tbody>
        <tr style={{ width: "100%" }}>
          <td data-se-cell="">{props.children}</td>
        </tr>
      </tbody>
    </table>
  );
}

/** A full width block, padding on its inner cell like `Container`. */
export function Section(props: Props<"table">) {
  return (
    <table {...LAYOUT} {...omit(props, "children")} data-se-split="padding">
      <tbody>
        <tr>
          <td data-se-cell="">{props.children}</td>
        </tr>
      </tbody>
    </table>
  );
}

/** A row of `Column`s. */
export function Row(props: Props<"table">) {
  return (
    <table {...LAYOUT} {...omit(props, "children")}>
      <tbody style={{ width: "100%" }}>
        <tr style={{ width: "100%" }}>{props.children}</tr>
      </tbody>
    </table>
  );
}

export function Column(props: Props<"td">) {
  return <td {...props} />;
}

export function Text(props: Props<"p">) {
  return (
    <p
      {...omit(props, "style")}
      style={css({"font-size": "14px", "line-height": "24px", "margin-top": "16px", "margin-bottom": "16px"}, props.style)}
    />
  );
}

/** `h1` unless `as` names another level. */
export function Heading(props: Props<"h1"> & { as?: "h1" | "h2" | "h3" | "h4" | "h5" | "h6" }) {
  return <Dynamic component={props.as ?? "h1"} {...omit(props, "as")} />;
}

export function Link(props: Props<"a">) {
  return (
    <a
      target="_blank"
      {...omit(props, "style")}
      style={css({color: "#067df7", "text-decoration-line": "none"}, props.style)}
    />
  );
}

/** A link that looks like a button: padding on the anchor, which every client but Outlook respects. */
export function Button(props: Props<"a">) {
  return (
    <a
      target="_blank"
      {...omit(props, "style")}
      style={css({display: "inline-block",
        "line-height": "100%",
        "text-decoration": "none",
        "max-width": "100%",
        "mso-padding-alt": "0px"}, props.style)}
    />
  );
}

export function Img(props: Props<"img">) {
  return (
    <img
      alt=""
      {...omit(props, "style")}
      style={css({display: "block", outline: "none", border: "none", "text-decoration": "none"}, props.style)}
    />
  );
}

export function Hr(props: Props<"hr">) {
  return (
    <hr
      {...omit(props, "style")}
      style={css({width: "100%",
        border: "none",
        "border-color": "transparent",
        "border-top": "1px solid #eaeaea"}, props.style)}
    />
  );
}

const PREVIEW_MAX = 200;

/** The line inbox lists show after the subject, hidden in the mail itself. */
export function Preview(props: { children: string }) {
  const text = () => props.children.slice(0, PREVIEW_MAX);
  return (
    <div
      data-se-skip-text=""
      style={{ display: "none", overflow: "hidden", "line-height": "1px", opacity: 0, "max-height": 0, "max-width": 0 }}
    >
      {text()}
      {/* Fills the rest of the preview, otherwise clients show the start of the body there. */}
      {"\u00a0\u200c\u200b\u200d\ufeff".repeat(Math.max(0, PREVIEW_MAX - text().length))}
    </div>
  );
}

/** A web font with its fallbacks. Must sit inside `Head`. */
export function Font(props: {
  fontFamily: string;
  fallbackFontFamily: string | string[];
  webFont?: { url: string; format: "woff" | "woff2" | "truetype" | "opentype" | "embedded-opentype" | "svg" };
  fontStyle?: string;
  fontWeight?: string | number;
}) {
  const fallbacks = () => [props.fallbackFontFamily].flat();
  return (
    <style>
      {`@font-face { font-family: '${props.fontFamily}'; font-style: ${props.fontStyle ?? "normal"}; font-weight: ${props.fontWeight ?? 400}; mso-font-alt: '${fallbacks()[0]}';${props.webFont ? ` src: url(${props.webFont.url}) format('${props.webFont.format}');` : ""} }
* { font-family: '${props.fontFamily}', ${fallbacks().join(", ")}; }`}
    </style>
  );
}

/** The component's defaults, then the caller's style, as one style attribute. */
function css(defaults: Record<string, string | number>, style: JSX.CSSProperties | string | false | undefined): string {
  const merged = new Map(Object.entries(defaults).map(([k, v]) => [k, String(v)]));
  if (typeof style === "string") {
    for (const part of style.split(";")) {
      const at = part.indexOf(":");
      if (at > 0) merged.set(part.slice(0, at).trim(), part.slice(at + 1).trim());
    }
  } else if (style) {
    for (const [k, v] of Object.entries(style)) if (v !== undefined) merged.set(k, String(v));
  }
  return [...merged].map(([k, v]) => `${k}:${v}`).join(";");
}
