# @werkright/solid-email

React Email's components for Solid 2, styled with Tailwind v4 classes that are inlined when the mail renders.

Not affiliated with React Email or Resend. The components and their markup are ported from
[React Email](https://github.com/resend/react-email) (MIT).

## Install

```sh
bun add @werkright/solid-email css-tree
```

`css-tree` is only needed for Tailwind inlining.

## Components

`Html`, `Head`, `Body`, `Preview`, `Container`, `Section`, `Row`, `Column`, `Text`, `Heading`, `Link`, `Button`,
`Img`, `Hr`, `Font`, with React Email's props and table markup. `class` and `style` work like on any Solid element.

## Rendering with Tailwind v4

Compile a mail stylesheet with your app's Tailwind build and hand it to `render`.

```css
/* mail.css */
@import "tailwindcss/theme";
@import "tailwindcss/utilities";
```

```tsx
import { Body, Container, Html, Text } from "@werkright/solid-email";
import { render } from "@werkright/solid-email/render";
import css from "./mail.css?inline";

const html = await render(
  () => (
    <Html>
      <Body class="bg-zinc-100 py-10">
        <Container class="max-w-140 rounded-lg bg-white px-10">
          <Text class="text-xl font-bold">Hello</Text>
        </Container>
      </Body>
    </Html>
  ),
  { css },
);
```

`render` renders without hydration markers, then inlines every class the mail uses into `style`.

- CSS variables are resolved and `oklch` colors become `rgb`, which mail clients understand.
- `calc()` of plain numbers is evaluated and `rem` becomes `px`, which Outlook needs.
- Logical properties (`padding-inline`, `margin-block`) become physical sides.
- Padding of `Container` and `Section` moves to their inner cell, and `Body` keeps only its background, as React
  Email does for Outlook, Klaviyo, Yahoo and AOL.
- Rules a style attribute cannot hold (media queries, hover) stay in a `<style>` in the head, for the mail's own
  classes only.

No Tailwind compiler or native module runs while rendering, so it works inside a compiled single binary.

`toPlainText(html)` gives the text part of a mail.
