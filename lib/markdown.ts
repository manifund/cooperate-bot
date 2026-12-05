import type { JSONContent } from "@tiptap/core";

// Tiptap JSON to Markdown, for /memos/<slug>.md and /llms.txt.
export function toMarkdown(doc: JSONContent): string {
  return blocks(doc.content ?? [], "").trim() + "\n";
}

function blocks(nodes: JSONContent[], indent: string): string {
  return nodes.map((n) => block(n, indent)).join("\n\n");
}

function block(n: JSONContent, indent: string): string {
  switch (n.type) {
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
