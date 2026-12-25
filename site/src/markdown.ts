// Markdown to HTML. The input can be hostile: a pull request body is written by
// anyone who can open one. Only the tags in this file reach the page. All text,
// raw HTML included, goes through the `text` callback, which escapes it.
import { escape, raw, slug, type Raw } from "./html.ts";

export interface Options {
  /** Base for relative links. Without it, relative links stay as they are. */
  base?: string;
  /** The HTML for an image, or "" to leave it out. */
  image?: (src: string, alt: string) => string;
  /** Heading level for the largest heading. */
  top?: number;
}

const element = (tag: string) => (children: string) => `<${tag}>${children}</${tag}>`;

export function safeLink(href: string, base?: string): string | undefined {
  if (!base && /^(#|\.{0,2}\/|[a-z-]+\/(#|$))/.test(href)) return href;
  try {
    const url = new URL(href, base);
    return url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** Runs `change` on the text outside fenced code blocks. */
function outsideFences(source: string, change: (text: string) => string) {
  return source
    .split(/(^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\2[`~]*[ \t]*$)/m)
    .filter((_, i) => i % 3 !== 2)
    .map((part, i) => (i % 2 ? part : change(part)))
    .join("");
}

const attribute = (tag: string, name: string) =>
  tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"))?.slice(1).find(Boolean) ?? "";

/** GitHub writes some uploads as <img>. Turn those into Markdown images. */
export const normalise = (source: string) =>
  outsideFences(source.replaceAll("\r\n", "\n"), (text) =>
    text
      .replace(/<!--[\s\S]*?(-->|$)/g, "")
      .replace(/<img\b[^>]*>/gi, (tag) => {
        const src = attribute(tag, "src").replace(/[\s()<>]/g, encodeURIComponent);
        return src ? `\n\n![${attribute(tag, "alt").replace(/[[\]\\\n]/g, " ")}](${src})\n\n` : "";
      })
      .replace(/<\/?(details|summary|p|div|br|sub|sup|kbd|picture|source)\b[^>]*>/gi, "\n\n"),
  );

export function markdown(source: string, options: Options = {}): Raw {
  const text = normalise(source);
  const levels: number[] = [];
  outsideFences(text, (part) => (levels.push(...[...part.matchAll(/^ {0,3}(#{1,6})\s/gm)].map((m) => m[1]!.length)), part));
  const shift = (options.top ?? 2) - Math.min(...levels, 6);
  const out = Bun.markdown.render(
    text,
    {
      text: (text) => escape(text),
      html: (children) => `<p>${children}</p>`,
      heading: (children, { level }) => {
        const n = Math.min(level + shift, 6);
        const id = options.base ? "" : ` id="${slug(children.replace(/<[^>]+>/g, ""))}"`;
        return `<h${n}${id}>${children}</h${n}>`;
      },
      paragraph: (children) => (children.trim() ? `<p>${children}</p>` : ""),
      blockquote: element("blockquote"),
      code: (children) => `<pre tabindex="0"><code>${children}</code></pre>`,
      codespan: element("code"),
      strong: element("strong"),
      emphasis: element("em"),
      strikethrough: element("s"),
      hr: () => "<hr>",
      list: (children, { ordered }) => (ordered ? `<ol>${children}</ol>` : `<ul>${children}</ul>`),
      listItem: (children, meta) => {
        const box = meta?.checked === undefined ? "" : meta.checked ? "Done: " : "To do: ";
        return `<li>${box}${children}</li>`;
      },
      table: (children) => `<div class="scroll" tabindex="0" role="region" aria-label="Table"><table>${children}</table></div>`,
      thead: element("thead"),
      tbody: element("tbody"),
      tr: element("tr"),
      th: element("th"),
      td: element("td"),
      link: (children, { href }) => {
        const safe = safeLink(href, options.base);
        return safe ? `<a href="${escape(safe)}"${options.base ? ' rel="nofollow ugc"' : ""}>${children}</a>` : children;
      },
      image: (alt, { src }) => options.image?.(src, alt) ?? "",
    },
    { tables: true, tasklists: true, strikethrough: true, autolinks: true },
  );
  return raw(out);
}
