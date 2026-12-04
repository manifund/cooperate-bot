"use client";

import Placeholder from "@tiptap/extension-placeholder";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useRef, useState, type RefObject } from "react";
import { CommentMark } from "./comment-mark";

export type Selection = { from: number; to: number; quote: string; top: number };

// The memo body. Editors' changes save on a short debounce (last write wins); changes
// from others load in whenever this person isn't mid-edit.
export function MemoEditor({
  body,
  editable,
  onSave,
  onReady,
  onSelect,
  onAnchorClick,
  onAnchorsChange,
  flushRef,
}: {
  body: string;
  editable: boolean;
  onSave: (body: string, text: string) => Promise<void>;
  onReady: (editor: Editor) => void;
  onSelect: (sel: Selection | null) => void;
  onAnchorClick: (id: string) => void;
  onAnchorsChange: (ids: string[]) => void;
  flushRef: RefObject<(() => Promise<void>) | null>;
}) {
  const wrapper = useRef<HTMLDivElement>(null);
  const synced = useRef(body); // the last body we know the server has
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [status, setStatus] = useState<"saved" | "saving" | "error">("saved");

  const editor = useEditor({
    immediatelyRender: false,
    editable,
    extensions: [
      StarterKit.configure({ link: { openOnClick: !editable, autolink: true } }),
      Placeholder.configure({ placeholder: "Start writing your memo…" }),
      CommentMark,
    ],
    content: parse(body),
    editorProps: { attributes: { class: "min-h-[40vh]" } },
    onCreate: ({ editor }) => {
      onReady(editor);
      onAnchorsChange(anchorIds(editor));
    },
    onUpdate: ({ editor }) => {
      onAnchorsChange(anchorIds(editor));
      dirty.current = true;
      setStatus("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(editor), 700);
    },
    onSelectionUpdate: ({ editor }) => {
      const { from, to, empty } = editor.state.selection;
      if (empty || !wrapper.current) return onSelect(null);
      const top =
        editor.view.coordsAtPos(from).top -
        wrapper.current.getBoundingClientRect().top;
      onSelect({
        from,
        to,
        quote: editor.state.doc.textBetween(from, to, " "),
        top,
      });
    },
  });

  async function flush(ed: Editor) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const next = JSON.stringify(ed.getJSON());
    try {
      await onSave(next, ed.getText({ blockSeparator: "\n" }));
      synced.current = next;
      dirty.current = timer.current !== null; // more typing since?
      setStatus("saved");
    } catch {
      setStatus("error");
    }
  }

  // Lets the page save right away (before attaching an inline comment).
  useEffect(() => {
    flushRef.current = editor ? () => flush(editor) : null;
  });

  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);

  // Others' edits.
  useEffect(() => {
    if (!editor || body === synced.current) return;
    if (dirty.current || editor.isFocused) return;
    editor.commands.setContent(parse(body), { emitUpdate: false });
    synced.current = body;
    onAnchorsChange(anchorIds(editor));
  }, [body, editor, onAnchorsChange]);

  // Save on the way out.
  useEffect(() => {
    const onLeave = () => {
      if (editor && dirty.current) void flush(editor);
    };
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("beforeunload", onLeave);
      onLeave();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  return (
    <div ref={wrapper} className="relative">
      {editable && editor && <Toolbar editor={editor} status={status} />}
      <div
        className="memo-prose"
        onClick={(e) => {
          const el = (e.target as HTMLElement).closest("[data-comment-id]");
          const id = el?.getAttribute("data-comment-id");
          if (id) onAnchorClick(id);
        }}
      >
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}

function parse(body: string) {
  try {
    return JSON.parse(body);
  } catch {
    return { type: "doc", content: [{ type: "paragraph" }] };
  }
}

// Comment anchor ids in document order.
function anchorIds(editor: Editor) {
  const ids: string[] = [];
  editor.state.doc.descendants((node) => {
    for (const m of node.marks)
      if (m.type.name === "comment" && m.attrs.id && !ids.includes(m.attrs.id))
        ids.push(m.attrs.id);
  });
  return ids;
}

function Toolbar({
  editor,
  status,
}: {
  editor: Editor;
  status: "saved" | "saving" | "error";
}) {
  const btn =
    "rounded-md px-2 py-1 text-sm text-canopy-soft hover:bg-mist hover:text-canopy";
  const c = () => editor.chain().focus();
  return (
    <div className="sticky top-[57px] z-10 -mx-2 mb-4 flex flex-wrap items-center gap-0.5 border-b border-mist bg-paper/95 px-2 py-1.5 backdrop-blur">
      <button className={`${btn} font-bold`} onClick={() => c().toggleBold().run()}>
        Bold
      </button>
      <button className={`${btn} italic`} onClick={() => c().toggleItalic().run()}>
        Italic
      </button>
      <button className={btn} onClick={() => c().toggleHeading({ level: 2 }).run()}>
        Heading
      </button>
      <button className={btn} onClick={() => c().toggleHeading({ level: 3 }).run()}>
        Subheading
      </button>
      <button className={btn} onClick={() => c().toggleBulletList().run()}>
        Bullets
      </button>
      <button className={btn} onClick={() => c().toggleOrderedList().run()}>
        Numbers
      </button>
      <button className={btn} onClick={() => c().toggleBlockquote().run()}>
        Quote
      </button>
      <span
        className={`ml-auto text-xs ${status === "error" ? "text-warn" : "text-canopy-soft"}`}
        aria-live="polite"
      >
        {status === "saving"
          ? "Saving…"
          : status === "error"
            ? "Not saved. Check your connection."
            : "Saved"}
      </span>
    </div>
  );
}
