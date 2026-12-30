import { z } from "zod/v4";
import { ToolInputError, truncateSnippet } from "./shared.js";

/* ------------------------------------------------------------------ */
/* Schemas                                                             */
/* ------------------------------------------------------------------ */

export const auditWcagRouteInputSchema = z.object({
  route: z
    .string()
    .min(1)
    .describe("Frontend route being audited, e.g. '/checkout' or '/login'."),
  snapshot: z
    .union([z.string(), z.record(z.string(), z.unknown())])
    .optional()
    .describe(
      "Optional Playwright browser_snapshot / accessibility-tree text or HTML string. When omitted, a bundled offline mock snapshot is audited instead of launching a browser.",
    ),
  url: z
    .string()
    .optional()
    .describe("Optional URL of the route (informational only; never fetched by this tool)."),
});

export const wcagViolationSchema = z.object({
  rule: z.string(),
  wcag: z.string(),
  criterion: z.string(),
  level: z.enum(["A", "AA"]),
  severity: z.enum(["critical", "serious", "moderate", "minor"]),
  element: z.string(),
  selector: z.string(),
  line: z.number().int().positive().nullable(),
  snippet: z.string(),
  message: z.string(),
  suggestion: z.string(),
});

export const auditWcagRouteOutputSchema = z.object({
  route: z.string(),
  url: z.string().nullable(),
  wcagVersion: z.literal("2.2"),
  conformanceTarget: z.literal("AA"),
  source: z.enum(["provided-snapshot", "mock-snapshot"]),
  format: z.enum(["html", "playwright-aria-snapshot"]),
  violations: z.array(wcagViolationSchema),
  summary: z.object({
    total: z.number().int().nonnegative(),
    critical: z.number().int().nonnegative(),
    serious: z.number().int().nonnegative(),
    moderate: z.number().int().nonnegative(),
    minor: z.number().int().nonnegative(),
    rulesEvaluated: z.number().int().positive(),
  }),
  notes: z.array(z.string()),
});

export type AuditWcagRouteInput = z.infer<typeof auditWcagRouteInputSchema>;
export type AuditWcagRouteOutput = z.infer<typeof auditWcagRouteOutputSchema>;
export type WcagViolation = z.infer<typeof wcagViolationSchema>;
export type ViolationRule = WcagViolation["rule"];

/* ------------------------------------------------------------------ */
/* Bundled offline mock snapshot                                       */
/* ------------------------------------------------------------------ */

export const MOCK_ROUTE_SNAPSHOT = `<!doctype html>
<html>
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
    <title>Demo checkout</title>
  </head>
  <body>
    <center><h1>Checkout</h1></center>
    <img src="/hero.png">
    <img src="" alt="Empty source">
    <div onclick="submitOrder()">Place order</div>
    <form>
      <input type="text" placeholder="Email address">
      <button></button>
    </form>
    <a href="/home"></a>
    <h3>Order summary</h3>
    <p>Total: 120.000 VND</p>
  </body>
</html>
`;

const RULES_EVALUATED = 10;

/* ------------------------------------------------------------------ */
/* Lightweight HTML tokenizer                                          */
/* ------------------------------------------------------------------ */

interface HtmlTag {
  raw: string;
  name: string;
  attrs: string;
  index: number;
  /** Index right after the opening tag's '>' */
  contentStart: number;
  selfClosing: boolean;
}

const VOID_ELEMENTS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

function lineAt(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < source.length; i += 1) {
    if (source.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function parseAttrs(attrs: string): Map<string, string | null> {
  const map = new Map<string, string | null>();
  const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(attrs)) !== null) {
    const key = (m[1] ?? "").toLowerCase();
    if (!key) continue;
    const value = m[2] ?? m[3] ?? m[4] ?? null;
    map.set(key, value);
  }
  return map;
}

function tokenizeHtml(html: string): HtmlTag[] {
  const tags: HtmlTag[] = [];
  // Ignore comments and script/style bodies so their contents are not parsed as markup.
  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, (m) => " ".repeat(m.length))
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, (m) => m.replace(/[^\n]/g, " "));

  const re = /<([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^<>]*?)?)(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cleaned)) !== null) {
    const name = (m[1] ?? "").toLowerCase();
    const attrs = m[2] ?? "";
    const selfClosing = m[3] === "/" || VOID_ELEMENTS.has(name);
    tags.push({
      raw: m[0],
      name,
      attrs,
      index: m.index,
      contentStart: m.index + m[0].length,
      selfClosing,
    });
  }
  return tags;
}

function innerText(html: string, tag: HtmlTag, closingName = tag.name): string {
  if (tag.selfClosing) return "";
  const closeRe = new RegExp(`</${closingName}\\s*>`, "i");
  const rest = html.slice(tag.contentStart);
  const closeMatch = closeRe.exec(rest);
  const inner = closeMatch ? rest.slice(0, closeMatch.index) : rest.slice(0, 400);
  return inner
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function selectorFor(tag: HtmlTag, attrs: Map<string, string | null>): string {
  const id = attrs.get("id");
  if (id) return `${tag.name}#${id}`;
  const cls = attrs.get("class");
  if (cls) {
    const first = cls.split(/\s+/).filter(Boolean)[0];
    if (first) return `${tag.name}.${first}`;
  }
  const type = attrs.get("type");
  if (type) return `${tag.name}[type="${type}"]`;
  return tag.name;
}

function makeViolation(
  html: string,
  tag: HtmlTag,
  attrs: Map<string, string | null>,
  base: Omit<WcagViolation, "element" | "selector" | "line" | "snippet">,
): WcagViolation {
  return {
    ...base,
    element: tag.name,
    selector: selectorFor(tag, attrs),
    line: lineAt(html, tag.index),
    snippet: truncateSnippet(tag.raw),
  };
}

/* ------------------------------------------------------------------ */
/* HTML audit rules                                                    */
/* ------------------------------------------------------------------ */

function auditHtml(html: string): WcagViolation[] {
  const violations: WcagViolation[] = [];
  const tags = tokenizeHtml(html);

  // ---- document-level checks -------------------------------------
  const htmlTag = tags.find((t) => t.name === "html");
  if (htmlTag) {
    const attrs = parseAttrs(htmlTag.attrs);
    const lang = attrs.get("lang");
    if (!lang || lang.trim().length === 0) {
      violations.push(
        makeViolation(html, htmlTag, attrs, {
          rule: "html-lang",
          wcag: "3.1.1",
          criterion: "Language of Page",
          level: "A",
          severity: "serious",
          message: "The <html> element has no lang attribute.",
          suggestion: 'Add a language attribute, e.g. <html lang="vi"> or <html lang="en">.',
        }),
      );
    }
  }

  const viewport = tags.find((t) => t.name === "meta" && parseAttrs(t.attrs).get("name")?.toLowerCase() === "viewport");
  if (viewport) {
    const content = parseAttrs(viewport.attrs).get("content") ?? "";
    if (/user-scalable\s*=\s*no/i.test(content) || /maximum-scale\s*=\s*(1(?:\.0+)?)(?!\d)/i.test(content)) {
      violations.push(
        makeViolation(html, viewport, parseAttrs(viewport.attrs), {
          rule: "zoom-disabled",
          wcag: "1.4.4",
          criterion: "Resize Text",
          level: "AA",
          severity: "serious",
          message: "Viewport meta disables or caps pinch-zoom.",
          suggestion: 'Remove user-scalable=no / maximum-scale restrictions from the viewport meta tag.',
        }),
      );
    }
  }

  // ---- pre-compute labels and ids ---------------------------------
  const labelForIds = new Set<string>();
  for (const tag of tags) {
    if (tag.name !== "label") continue;
    const attrs = parseAttrs(tag.attrs);
    const forId = attrs.get("for");
    if (forId) labelForIds.add(forId.trim());
  }
  const headingLevels: Array<{ level: number; tag: HtmlTag }> = [];

  // Precompute which form controls are wrapped in a <label>.
  const wrappedControlStarts = new Set<number>();
  for (const tag of tags) {
    if (tag.name !== "label") continue;
    const closeIdx = html.toLowerCase().indexOf("</label", tag.contentStart);
    if (closeIdx === -1) continue;
    for (const inner of tags) {
      if (inner.index > tag.contentStart && inner.index < closeIdx) {
        wrappedControlStarts.add(inner.index);
      }
    }
  }

  for (const tag of tags) {
    const attrs = parseAttrs(tag.attrs);

    switch (tag.name) {
      case "img": {
        const alt = attrs.get("alt") ?? null;
        if (alt === null) {
          violations.push(
            makeViolation(html, tag, attrs, {
              rule: "image-alt",
              wcag: "1.1.1",
              criterion: "Non-text Content",
              level: "A",
              severity: "critical",
              message: "<img> is missing an alt attribute.",
              suggestion:
                'Add descriptive alt text, or alt="" if the image is purely decorative.',
            }),
          );
        }
        const src = attrs.get("src") ?? null;
        if (src === null || src.trim() === "" || src.trim() === "#") {
          violations.push(
            makeViolation(html, tag, attrs, {
              rule: "empty-src",
              wcag: "1.1.1",
              criterion: "Non-text Content",
              level: "A",
              severity: "serious",
              message: "<img> has an empty or missing src attribute.",
              suggestion: "Remove the broken image or point src at a valid asset.",
            }),
          );
        }
        break;
      }

      case "input": {
        const type = (attrs.get("type") ?? "text").toLowerCase();
        const excluded = new Set(["hidden", "submit", "button", "reset", "image"]);
        if (excluded.has(type)) break;
        const id = (attrs.get("id") ?? "").trim();
        const hasLabel =
          (id !== "" && labelForIds.has(id)) ||
          wrappedControlStarts.has(tag.index) ||
          hasNonEmpty(attrs.get("aria-label")) ||
          hasNonEmpty(attrs.get("aria-labelledby")) ||
          hasNonEmpty(attrs.get("title"));
        if (!hasLabel) {
          violations.push(
            makeViolation(html, tag, attrs, {
              rule: "missing-label",
              wcag: "3.3.2",
              criterion: "Labels or Instructions",
              level: "A",
              severity: "critical",
              message: `<input type="${type}"> has no programmatic label.`,
              suggestion:
                'Associate a <label for="..."> with the input id, or add aria-label. Placeholders are not labels.',
            }),
          );
        }
        if (type === "image") {
          const alt = attrs.get("alt") ?? null;
          if (alt === null || alt.trim() === "") {
            violations.push(
              makeViolation(html, tag, attrs, {
                rule: "image-alt",
                wcag: "1.1.1",
                criterion: "Non-text Content",
                level: "A",
                severity: "critical",
                message: '<input type="image"> has no alt text.',
                suggestion: "Add an alt attribute describing the button action.",
              }),
            );
          }
        }
        break;
      }

      case "select":
      case "textarea": {
        const id = (attrs.get("id") ?? "").trim();
        const hasLabel =
          (id !== "" && labelForIds.has(id)) ||
          wrappedControlStarts.has(tag.index) ||
          hasNonEmpty(attrs.get("aria-label")) ||
          hasNonEmpty(attrs.get("aria-labelledby")) ||
          hasNonEmpty(attrs.get("title"));
        if (!hasLabel) {
          violations.push(
            makeViolation(html, tag, attrs, {
              rule: "missing-label",
              wcag: "3.3.2",
              criterion: "Labels or Instructions",
              level: "A",
              severity: "critical",
              message: `<${tag.name}> has no programmatic label.`,
              suggestion: 'Associate a <label for="..."> with the control id, or add aria-label.',
            }),
          );
        }
        break;
      }

      case "button": {
        const text = innerText(html, tag).trim();
        const hasName =
          text.length > 0 ||
          hasNonEmpty(attrs.get("aria-label")) ||
          hasNonEmpty(attrs.get("aria-labelledby")) ||
          hasNonEmpty(attrs.get("title"));
        if (!hasName) {
          violations.push(
            makeViolation(html, tag, attrs, {
              rule: "button-name",
              wcag: "4.1.2",
              criterion: "Name, Role, Value",
              level: "A",
              severity: "critical",
              message: "<button> has no accessible name.",
              suggestion: "Add visible text inside the button or an aria-label.",
            }),
          );
        }
        break;
      }

      case "a": {
        const text = innerText(html, tag).trim();
        const hasName =
          text.length > 0 ||
          hasNonEmpty(attrs.get("aria-label")) ||
          hasNonEmpty(attrs.get("aria-labelledby")) ||
          hasNonEmpty(attrs.get("title"));
        const href = attrs.get("href") ?? null;
        if (!hasName || href === null || href.trim() === "" || href.trim() === "#") {
          violations.push(
            makeViolation(html, tag, attrs, {
              rule: "link-name",
              wcag: "2.4.4",
              criterion: "Link Purpose (In Context)",
              level: "A",
              severity: "serious",
              message:
                !hasName
                  ? "<a> has no accessible name."
                  : "<a> uses a missing or placeholder href, so it is not a real link.",
              suggestion:
                'Give the link discernible text and a real destination, or use a <button> for actions.',
            }),
          );
        }
        break;
      }

      case "div":
      case "span": {
        const onClick = attrs.get("onclick");
        const cursorPointer = /cursor\s*:\s*pointer/i.test(attrs.get("style") ?? "");
        const role = (attrs.get("role") ?? "").toLowerCase();
        const tabindex = attrs.get("tabindex");
        if (onClick !== null || (cursorPointer && role === "button")) {
          const hasRole = role === "button" || role === "link";
          const focusable = tabindex !== null;
          if (!hasRole || !focusable) {
            violations.push(
              makeViolation(html, tag, attrs, {
                rule: "clickable-div",
                wcag: "2.1.1",
                criterion: "Keyboard",
                level: "A",
                severity: "serious",
                message: `<${tag.name}> handles clicks but is not keyboard-accessible.`,
                suggestion:
                  'Use a native <button type="button">, or add role="button", tabindex="0", and Enter/Space key handling.',
              }),
            );
          }
        }
        break;
      }

      case "center": {
        violations.push(
          makeViolation(html, tag, attrs, {
            rule: "center-tag",
            wcag: "1.3.1",
            criterion: "Info and Relationships",
            level: "A",
            severity: "moderate",
            message: "Deprecated <center> element is used for layout/presentation.",
            suggestion:
              "Remove <center> and align content with CSS (e.g. text-align: center / margin-inline: auto).",
          }),
        );
        break;
      }

      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6": {
        headingLevels.push({ level: Number(tag.name.slice(1)), tag });
        break;
      }

      default:
        break;
    }
  }

  // ---- heading order ----------------------------------------------
  if (headingLevels.length > 0) {
    if (headingLevels[0]?.level !== 1) {
      const first = headingLevels[0];
      if (first) {
        violations.push(
          makeViolation(html, first.tag, parseAttrs(first.tag.attrs), {
            rule: "heading-order",
            wcag: "1.3.1",
            criterion: "Info and Relationships",
            level: "A",
            severity: "moderate",
            message: `First heading is <h${first.level}>; the page should start with an <h1>.`,
            suggestion: "Use a single <h1> for the page title, then descend in order.",
          }),
        );
      }
    }
    for (let i = 1; i < headingLevels.length; i += 1) {
      const prev = headingLevels[i - 1];
      const cur = headingLevels[i];
      if (!prev || !cur) continue;
      if (cur.level > prev.level + 1) {
        violations.push(
          makeViolation(html, cur.tag, parseAttrs(cur.tag.attrs), {
            rule: "heading-order",
            wcag: "1.3.1",
            criterion: "Info and Relationships",
            level: "A",
            severity: "moderate",
            message: `Heading level jumps from <h${prev.level}> to <h${cur.level}>.`,
            suggestion: `Use <h${prev.level + 1}> for this section or restructure headings hierarchically.`,
          }),
        );
      }
    }
  }

  return violations;
}

function hasNonEmpty(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

/* ------------------------------------------------------------------ */
/* Playwright aria-snapshot audit                                      */
/* ------------------------------------------------------------------ */

const NAMED_CONTROLS = new Set([
  "button",
  "link",
  "textbox",
  "searchbox",
  "combobox",
  "checkbox",
  "radio",
  "slider",
  "spinbutton",
  "switch",
]);

const ARIA_LINE_RE = /^(\s*)-\s+([a-z]+)(.*)$/i;

function auditAriaSnapshot(snapshot: string): WcagViolation[] {
  const violations: WcagViolation[] = [];
  const lines = snapshot.split(/\r?\n/);
  let previousHeading = 0;
  let sawAnyNode = false;

  lines.forEach((line, idx) => {
    const match = ARIA_LINE_RE.exec(line);
    if (!match) return;
    sawAnyNode = true;
    const role = (match[2] ?? "").toLowerCase();
    const rest = match[3] ?? "";
    const lineNo = idx + 1;
    // Accessible name is the first double-quoted token after the role.
    const nameMatch = /"((?:[^"\\]|\\.)*)"/.exec(rest);
    const name = nameMatch ? (nameMatch[1] ?? "").trim() : "";

    const push = (v: Omit<WcagViolation, "element" | "selector" | "line" | "snippet">) => {
      violations.push({
        ...v,
        element: role,
        selector: `aria/${role}[line=${lineNo}]`,
        line: lineNo,
        snippet: truncateSnippet(line.trim()),
      });
    };

    if (role === "img" && name.length === 0) {
      push({
        rule: "image-alt",
        wcag: "1.1.1",
        criterion: "Non-text Content",
        level: "A",
        severity: "critical",
        message: "Image node in the accessibility tree has no accessible name (alt).",
        suggestion: 'Add meaningful alt text, or alt="" with role="presentation" for decorative images.',
      });
    }

    if (role === "generic" && /\[cursor=pointer\]/i.test(rest)) {
      push({
        rule: "clickable-div",
        wcag: "2.1.1",
        criterion: "Keyboard",
        level: "A",
        severity: "serious",
        message: "Clickable generic container has no semantic role or keyboard affordance.",
        suggestion: 'Replace with a native <button>/<a>, or add an appropriate role and keyboard handlers.',
      });
    }

    if (NAMED_CONTROLS.has(role) && name.length === 0) {
      if (role === "button" || role === "link") {
        push({
          rule: role === "button" ? "button-name" : "link-name",
          wcag: role === "button" ? "4.1.2" : "2.4.4",
          criterion: role === "button" ? "Name, Role, Value" : "Link Purpose (In Context)",
          level: "A",
          severity: role === "button" ? "critical" : "serious",
          message: `<${role}> node has no accessible name.`,
          suggestion:
            role === "button"
              ? "Add visible text or aria-label to the button."
              : "Add discernible link text describing the destination.",
        });
      } else {
        push({
          rule: "missing-label",
          wcag: "3.3.2",
          criterion: "Labels or Instructions",
          level: "A",
          severity: "critical",
          message: `<${role}> control has no accessible name (label).`,
          suggestion: "Associate a <label> or add aria-label / aria-labelledby.",
        });
      }
    }

    if (role === "heading") {
      const levelMatch = /\[level=(\d+)\]/i.exec(rest);
      const level = levelMatch ? Number(levelMatch[1]) : 2;
      if (previousHeading === 0 && level !== 1) {
        push({
          rule: "heading-order",
          wcag: "1.3.1",
          criterion: "Info and Relationships",
          level: "A",
          severity: "moderate",
          message: `First heading has level ${level}; the page should start with level 1.`,
          suggestion: "Make the page title an <h1>.",
        });
      } else if (previousHeading > 0 && level > previousHeading + 1) {
        push({
          rule: "heading-order",
          wcag: "1.3.1",
          criterion: "Info and Relationships",
          level: "A",
          severity: "moderate",
          message: `Heading level jumps from ${previousHeading} to ${level}.`,
          suggestion: "Do not skip heading levels.",
        });
      }
      previousHeading = level;
    }
  });

  if (!sawAnyNode) {
    throw new ToolInputError(
      "Snapshot did not contain recognizable HTML tags or Playwright aria-snapshot nodes.",
    );
  }
  return violations;
}

/* ------------------------------------------------------------------ */
/* Handler                                                             */
/* ------------------------------------------------------------------ */

function serializeSnapshot(snapshot: AuditWcagRouteInput["snapshot"]): string | undefined {
  if (snapshot === undefined) return undefined;
  if (typeof snapshot === "string") return snapshot;
  return JSON.stringify(snapshot);
}

export function runAuditWcagRoute(input: AuditWcagRouteInput): AuditWcagRouteOutput {
  const provided = serializeSnapshot(input.snapshot);
  let sourceText: string;
  let source: AuditWcagRouteOutput["source"];

  if (provided === undefined || provided.trim().length === 0) {
    sourceText = MOCK_ROUTE_SNAPSHOT;
    source = "mock-snapshot";
  } else {
    sourceText = provided;
    source = "provided-snapshot";
  }

  const looksLikeHtml = /<[a-zA-Z][^>]*>/.test(sourceText);
  const format: AuditWcagRouteOutput["format"] = looksLikeHtml ? "html" : "playwright-aria-snapshot";

  const violations = looksLikeHtml
    ? auditHtml(sourceText)
    : auditAriaSnapshot(sourceText);

  const summary = {
    total: violations.length,
    critical: violations.filter((v) => v.severity === "critical").length,
    serious: violations.filter((v) => v.severity === "serious").length,
    moderate: violations.filter((v) => v.severity === "moderate").length,
    minor: violations.filter((v) => v.severity === "minor").length,
    rulesEvaluated: RULES_EVALUATED,
  };

  const notes: string[] = [];
  if (source === "mock-snapshot") {
    notes.push(
      "No snapshot was provided; audited the bundled offline mock route snapshot (no browser was launched).",
    );
  }
  notes.push(
    "Offline static audit only: color contrast, focus visibility, and live computed styles are not evaluated.",
  );
  notes.push("Audit was read-only; no target page or file was modified.");

  return {
    route: input.route,
    url: input.url ?? null,
    wcagVersion: "2.2",
    conformanceTarget: "AA",
    source,
    format,
    violations,
    summary,
    notes,
  };
}
