"use client";

import { mergeAttributes, Node, type Editor, type JSONContent } from "@tiptap/core";
import Placeholder from "@tiptap/extension-placeholder";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useRef } from "react";

export type { Editor };
export type MentionKind = "@" | "#";

// An @person or #channel in the composer, shown as a pill. It's sent as plain "@Name" text.
const Mention = Node.create({
  name: "mention",
  group: "inline",
  inline: true,
  atom: true,
  selectable: false,
  addAttributes() {
    return {
      kind: { default: "@" },
      value: { default: "" },
    };
  },
  parseHTML() {
    return [
      {
        tag: "span[data-mention]",
        getAttrs: (el) => ({
          kind: el.getAttribute("data-kind") ?? "@",
          value: el.getAttribute("data-value") ?? "",
        }),
      },
    ];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-mention": "",
        "data-kind": node.attrs.kind,
        "data-value": node.attrs.value,
        class: "mention-pill",
      }),
      `${node.attrs.kind}${node.attrs.value}`,
    ];
  },
  renderText: ({ node }) => `${node.attrs.kind}${node.attrs.value}`,
});

// The composer's text box: a small Tiptap editor with the memo editor's formatting (bold,
// italic, strike, code, links, lists, quotes, code blocks) and Markdown shortcuts as you
// type ("- " starts a list, **bold**, `code`…). The parent handles keys first (sending,
// the suggestion menu) and reads the caret's text to suggest mentions.
export function ChatEditor({
  initial,
  placeholder,
  autoFocus,
  onChange,
  onKeyDown,
  onSpace,
  onPasteFiles,
  onFocusChange,
  editorRef,
}: {
  initial: JSONContent | string;
  placeholder: string;
  autoFocus: boolean;
  onChange: (editor: Editor) => void;
  onKeyDown: (event: KeyboardEvent, editor: Editor) => boolean;
  onSpace: (editor: Editor) => boolean;
  onPasteFiles: (event: ClipboardEvent | DragEvent) => boolean;
  onFocusChange: (focused: boolean) => void;
  editorRef: { current: Editor | null };
}) {
  // The editor's handlers are set once, so they call the latest props through this ref.
  const props = useRef({ onChange, onKeyDown, onSpace, onPasteFiles, onFocusChange });
  useEffect(() => {
    props.current = { onChange, onKeyDown, onSpace, onPasteFiles, onFocusChange };
  });

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: false,
        horizontalRule: false,
        hardBreak: false,
        underline: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      }),
      Placeholder.configure({ placeholder }),
      Mention,
    ],
    content: initial,
    autofocus: autoFocus ? "end" : false,
    editorProps: {
      attributes: {
        "aria-label": placeholder,
        "aria-multiline": "true",
        role: "textbox",
        class:
          "max-h-[200px] overflow-y-auto px-1 py-1.5 font-serif text-[13.5px] leading-[1.55] break-words",
      },
      handleKeyDown: (view, event) => {
        const ed = editorRef.current;
        return ed ? props.current.onKeyDown(event, ed) : false;
      },
      handleTextInput: (view, from, to, text) => {
        const ed = editorRef.current;
        return text === " " && ed ? props.current.onSpace(ed) : false;
      },
      handlePaste: (view, event) => props.current.onPasteFiles(event),
      handleDrop: (view, event, slice, moved) => !moved && props.current.onPasteFiles(event),
    },
    onCreate: ({ editor }) => props.current.onChange(editor),
    onUpdate: ({ editor }) => props.current.onChange(editor),
    onSelectionUpdate: ({ editor }) => props.current.onChange(editor),
    onFocus: () => props.current.onFocusChange(true),
    onBlur: () => props.current.onFocusChange(false),
  });

  useEffect(() => {
    editorRef.current = editor;
    return () => {
      editorRef.current = null;
    };
  }, [editor, editorRef]);

  return <EditorContent editor={editor} className="chat-prose min-w-0 flex-1" />;
}

// The text in the caret's paragraph up to the caret, with pills as placeholders so they
// never count as a half-typed mention.
export function textBeforeCaret(editor: Editor) {
  const { $from, empty } = editor.state.selection;
  if (!empty || $from.parent.type.name === "codeBlock") return null;
  return $from.parent.textBetween(0, $from.parentOffset, undefined, "￼");
}

// Swaps the half-typed mention just before the caret for a pill and a space.
export function insertMention(editor: Editor, length: number, kind: MentionKind, value: string) {
  const at = editor.state.selection.from;
  editor
    .chain()
    .focus()
    .insertContentAt({ from: at - length, to: at }, [
      { type: "mention", attrs: { kind, value } },
      { type: "text", text: " " },
    ])
    .run();
}

// Bold, italic, strike, code, link and lists, for the toolbar and shortcuts.
export function toggleLink(editor: Editor) {
  if (editor.isActive("link"))
    return editor.chain().focus().extendMarkRange("link").unsetLink().run();
  const raw = window.prompt("Link to");
  const href = raw?.trim();
  if (!href) return editor.commands.focus();
  const url = /^(https?:\/\/|\/(?!\/))/i.test(href) ? href : `https://${href}`;
  if (editor.state.selection.empty)
    return editor
      .chain()
      .focus()
      .insertContent([
        { type: "text", text: url, marks: [{ type: "link", attrs: { href: url } }] },
        { type: "text", text: " " },
      ])
      .run();
  return editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
}

// Shift+Enter: a new line, or a new item in a list (an empty one ends the list).
export function newLine(editor: Editor) {
  return editor.commands.first(({ commands }) => [
    () => commands.newlineInCode(),
    () => commands.splitListItem("listItem"),
    () => commands.createParagraphNear(),
    () => commands.liftEmptyBlock(),
    () => commands.splitBlock(),
  ]);
}

// The editor's content as message text: plain text with light Markdown, which is how
// messages are stored and what components/chat-text.tsx renders.
export function toMessageText(doc: JSONContent) {
  return blocks(doc.content ?? [], "")
    .join("\n")
    .trim();
}

function blocks(nodes: JSONContent[], indent: string): string[] {
  return nodes.flatMap((n) => block(n, indent));
}

function block(n: JSONContent, indent: string): string[] {
  switch (n.type) {
    case "bulletList":
    case "orderedList": {
      const start = Number(n.attrs?.start ?? 1);
      return (n.content ?? []).flatMap((li, i) => {
        const marker = n.type === "orderedList" ? `${start + i}. ` : "- ";
        const [first, ...rest] = li.content ?? [];
        const head =
          first?.type === "paragraph"
            ? [indent + marker + inline(first.content)]
            : [
                indent + marker.trimEnd(),
                ...block(first ?? {}, indent + " ".repeat(marker.length)),
              ];
        const pad = indent + " ".repeat(marker.length);
        return [...head, ...blocks(rest, pad).map((l) => (l.trim() ? l : pad + l))];
      });
    }
    case "blockquote":
      return blocks(n.content ?? [], "").map((l) => `${indent}> ${l}`);
    case "codeBlock":
      return [
        indent + "```",
        ...inline(n.content)
          .split("\n")
          .map((l) => indent + l),
        indent + "```",
      ];
    default:
      return [indent + inline(n.content)];
  }
}

function inline(nodes: JSONContent[] | undefined): string {
  return (nodes ?? [])
    .map((n) => {
      if (n.type === "mention") return `${n.attrs?.kind ?? "@"}${n.attrs?.value ?? ""}`;
      const t = n.text ?? "";
      if (!t.trim() || !n.marks?.length) return t;
      // Delimiters go around the words, not the spaces next to them.
      const [, lead, core, trail] = /^(\s*)([^]*?)(\s*)$/.exec(t)!;
      let s = core;
      const has = (type: string) => n.marks!.find((m) => m.type === type);
      const link = has("link");
      if (link) s = s === link.attrs?.href ? s : `[${s}](${link.attrs?.href})`;
      if (has("code")) s = "`" + s + "`";
      if (has("strike")) s = `~~${s}~~`;
      if (has("italic")) s = `_${s}_`;
      if (has("bold")) s = `**${s}**`;
      return lead + s + trail;
    })
    .join("");
}

// A saved draft: the editor's JSON, or the plain text drafts used to be.
export function draftContent(saved: string): JSONContent | string {
  if (!saved) return "";
  try {
    const doc = JSON.parse(saved);
    if (doc?.type === "doc") return doc;
  } catch {}
  return {
    type: "doc",
    content: saved
      .split("\n")
      .map((line) => ({ type: "paragraph", content: line ? [{ type: "text", text: line }] : [] })),
  };
}
