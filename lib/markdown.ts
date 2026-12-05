import type { JSONContent } from "@tiptap/core";

// The Schedule memo's live block (components/memo/schedule-node.ts) on a line of its own.
// Readers get the slots filled in (pass `schedule`); agents get this marker, which
// fromMarkdown turns back into the block.
export const SCHEDULE_MARKER = "[[schedule]]";

// Tiptap JSON to Markdown, for /memos/<slug>.md and /llms.txt.
export function toMarkdown(doc: JSONContent, opts: { schedule?: string } = {}): string {
  return blocks(doc.content ?? [], "", opts).trim() + "\n";
}

export const hasSchedule = (doc: JSONContent) =>
  (doc.content ?? []).some((n) => n.type === "schedule");

type Opts = { schedule?: string };

function blocks(nodes: JSONContent[], indent: string, opts: Opts = {}): string {
  return nodes.map((n) => block(n, indent, opts)).join("\n\n");
}

function block(n: JSONContent, indent: string, opts: Opts = {}): string {
  switch (n.type) {
    case "schedule":
      return opts.schedule ?? SCHEDULE_MARKER;
    case "heading":
      return `${"#".repeat(Number(n.attrs?.level ?? 2))} ${inline(n.content)}`;
    case "paragraph":
      return indent + inline(n.content);
    case "bulletList":
    case "orderedList":
      return (n.content ?? [])
        .map((li, i) => {
          const marker = n.type === "orderedList" ? `${i + 1}. ` : "- ";
          const inner = (li.content ?? [])
            .map((c, j) =>
              j === 0 && c.type === "paragraph" ? inline(c.content) : block(c, indent + "  "),
            )
            .join("\n");
          return indent + marker + inner;
        })
        .join("\n");
    case "blockquote":
      return blocks(n.content ?? [], "")
        .split("\n")
        .map((l) => `> ${l}`)
        .join("\n");
    case "codeBlock":
      return "```\n" + inline(n.content) + "\n```";
    case "horizontalRule":
      return "---";
    case "image":
      return image(n);
    default:
      return inline(n.content);
  }
}

function inline(nodes: JSONContent[] | undefined): string {
  return (nodes ?? [])
    .map((n) => {
      if (n.type === "hardBreak") return "  \n";
      if (n.type === "image") return image(n);
      let t = n.text ?? "";
      for (const m of n.marks ?? []) {
        if (m.type === "bold") t = `**${t}**`;
        else if (m.type === "italic") t = `*${t}*`;
        else if (m.type === "code") t = "`" + t + "`";
        else if (m.type === "strike") t = `~~${t}~~`;
        else if (m.type === "link") t = `[${t}](${m.attrs?.href})`;
      }
      return t;
    })
    .join("");
}

function image(n: JSONContent) {
  const alt = String(n.attrs?.alt ?? "").replace(/[[\]]/g, "");
  return `![${alt}](${n.attrs?.src ?? ""})`;
}

// Markdown to Tiptap JSON, for memos agents write over MCP (convex/agentTools.ts). Covers what
// toMarkdown writes: headings, paragraphs, lists (one level), quotes, code blocks, rules,
// images on their own line, and bold, italic, code, strike, and links inline.
export function fromMarkdown(md: string): JSONContent {
  const content = parseBlocks(md.replace(/\r\n?/g, "\n").split("\n"));
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}

const LIST_ITEM = /^\s*([-*+]|\d+[.)])\s+(.*)$/;
const IMAGE_LINE = /^!\[([^\]]*)\]\(([^)\s]+)\)$/;

function parseBlocks(lines: string[]): JSONContent[] {
  const out: JSONContent[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const t = line.trim();
    if (!t) {
      i++;
      continue;
    }
    if (t.startsWith("```")) {
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith("```"); i++) code.push(lines[i]);
      i++;
      const text = code.join("\n");
      out.push({ type: "codeBlock", content: text ? [{ type: "text", text }] : [] });
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(t);
    if (h) {
      out.push({ type: "heading", attrs: { level: h[1].length }, content: parseInline(h[2]) });
      i++;
      continue;
    }
    if (t === SCHEDULE_MARKER) {
      out.push({ type: "schedule" });
      i++;
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) {
      out.push({ type: "horizontalRule" });
      i++;
      continue;
    }
    const img = IMAGE_LINE.exec(t);
    if (img) {
      out.push({ type: "image", attrs: { src: img[2], alt: img[1] || null } });
      i++;
      continue;
    }
    if (t.startsWith(">")) {
      const quoted: string[] = [];
      for (; i < lines.length && lines[i].trim().startsWith(">"); i++)
        quoted.push(lines[i].trim().replace(/^>\s?/, ""));
      out.push({ type: "blockquote", content: parseBlocks(quoted) });
      continue;
    }
    const li = LIST_ITEM.exec(line);
    if (li) {
      const ordered = /\d/.test(li[1]);
      const items: JSONContent[] = [];
      for (; i < lines.length; i++) {
        const m = LIST_ITEM.exec(lines[i]);
        if (m && /\d/.test(m[1]) === ordered)
          items.push({ type: "listItem", content: [paragraph(m[2])] });
        else if (m || !lines[i].trim()) break;
        else {
          // A wrapped line continues the item before it.
          const last = items.at(-1)!.content![0];
          last.content = [...(last.content ?? []), ...parseInline(" " + lines[i].trim())];
        }
      }
      out.push({ type: ordered ? "orderedList" : "bulletList", content: items });
      continue;
    }
    const para: string[] = [];
    for (; i < lines.length; i++) {
      const l = lines[i].trim();
      if (
        !l ||
        l.startsWith("```") ||
        l.startsWith(">") ||
        /^#{1,6}\s/.test(l) ||
        LIST_ITEM.test(lines[i]) ||
        IMAGE_LINE.test(l)
      )
        break;
      para.push(l);
    }
    out.push(paragraph(para.join(" ")));
  }
  return out;
}

function paragraph(text: string): JSONContent {
  const content = parseInline(text);
  return content.length ? { type: "paragraph", content } : { type: "paragraph" };
}

type Mark = { type: string; attrs?: Record<string, unknown> };

const INLINE =
  /(\*\*|__)(.+?)\1|~~(.+?)~~|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|(\*|_)(?=\S)(.+?)(?<=\S)\7/;

function parseInline(text: string, marks: Mark[] = []): JSONContent[] {
  const out: JSONContent[] = [];
  let rest = text;
  const push = (t: string, m: Mark[]) => {
    if (t) out.push(m.length ? { type: "text", text: t, marks: m } : { type: "text", text: t });
  };
  for (let m; (m = INLINE.exec(rest));) {
    push(rest.slice(0, m.index), marks);
    if (m[2] !== undefined) out.push(...parseInline(m[2], [...marks, { type: "bold" }]));
    else if (m[3] !== undefined) out.push(...parseInline(m[3], [...marks, { type: "strike" }]));
    else if (m[4] !== undefined) push(m[4], [...marks, { type: "code" }]);
    else if (m[5] !== undefined)
      out.push(...parseInline(m[5], [...marks, { type: "link", attrs: { href: m[6] } }]));
    else out.push(...parseInline(m[8], [...marks, { type: "italic" }]));
    rest = rest.slice(m.index + m[0].length);
  }
  push(rest, marks);
  return out;
}

// Plain text of a document, for memos' `text` field (previews and LLMs).
export function plainText(doc: JSONContent): string {
  const walk = (n: JSONContent): string =>
    n.text ??
    (n.content ?? []).map(walk).join(n.type === "doc" || n.type?.endsWith("List") ? "\n" : "");
  return (doc.content ?? []).map(walk).join("\n").trim();
}
