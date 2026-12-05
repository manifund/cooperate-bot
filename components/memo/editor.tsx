"use client";

import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useRef, type RefObject } from "react";
import type { Cursor } from "@/lib/presence";
import { imageFiles, uploadError, useUploadImage } from "@/lib/upload-image";
import { CommentMark } from "./comment-mark";
import { PresenceCursors, setRemoteCursors, type RemoteCursor } from "./presence-cursors";

export type Selection = { from: number; to: number; quote: string; top: number };
export type SaveStatus = "saved" | "saving" | "error";

// The memo body. Editors' changes save on a short debounce (last write wins); changes
// from others load in whenever this person isn't mid-edit. Other people's carets and
// pointers are drawn in (presence-cursors.ts), and this person's go out through onCursor.
export function MemoEditor({
  body,
  editable,
  onSave,
  onReady,
  onSelect,
  onAnchorClick,
  onAnchorsChange,
  onStatus,
  onUploadStatus,
  flushRef,
  cursors,
  onCursor,
  insertImagesRef,
}: {
  body: string;
  editable: boolean;
  onSave: (body: string, text: string) => Promise<void>;
  onReady: (editor: Editor) => void;
  onSelect: (sel: Selection | null) => void;
  onAnchorClick: (id: string) => void;
  onAnchorsChange: (ids: string[]) => void;
  onStatus: (s: SaveStatus) => void;
  onUploadStatus: (message: string | null) => void;
  flushRef: RefObject<(() => Promise<void>) | null>;
  cursors: RemoteCursor[];
  onCursor: (c: Cursor | undefined) => void;
  insertImagesRef: RefObject<((files: File[]) => void) | null>;
}) {
  const wrapper = useRef<HTMLDivElement>(null);
  const synced = useRef(body); // the last body we know the server has
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const uploadImage = useUploadImage();
  // Pasted and dropped images; the editor's handlers are set once, so they read this ref.
  const insertImages = useRef<(files: File[], at?: number) => void>(() => {});

  const editor = useEditor({
    immediatelyRender: false,
    editable,
    extensions: [
      StarterKit.configure({ link: { openOnClick: !editable, autolink: true } }),
      Placeholder.configure({ placeholder: "Start writing your memo…" }),
      CommentMark,
      PresenceCursors,
      Image.configure({ HTMLAttributes: { loading: "lazy" } }),
    ],
    content: parse(body),
    editorProps: {
      handlePaste: (view, event) => {
        const files = imageFiles(event.clipboardData);
        if (!view.editable || !files.length) return false;
        event.preventDefault();
        insertImages.current(files);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = imageFiles(event.dataTransfer);
        if (moved || !view.editable || !files.length) return false;
        event.preventDefault();
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        insertImages.current(files, at);
        return true;
      },
    },
    onCreate: ({ editor }) => {
      onReady(editor);
      onAnchorsChange(anchorIds(editor));
    },
    onUpdate: ({ editor }) => {
      onAnchorsChange(anchorIds(editor));
      if (!editor.isEditable) return; // read-only viewers never save
      dirty.current = true;
      onStatus("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(editor), 700);
    },
    onSelectionUpdate: ({ editor }) => {
      shareCaret(editor);
      const { from, to, empty } = editor.state.selection;
      if (empty || !wrapper.current) return onSelect(null);
      const top = editor.view.coordsAtPos(from).top - wrapper.current.getBoundingClientRect().top;
      onSelect({ from, to, quote: editor.state.doc.textBetween(from, to, " "), top });
    },
  });

  // An editor with the cursor in the text shares their caret; anyone else, their pointer.
  const hasCaret = (ed: Editor) => ed.isEditable && ed.isFocused;
  function shareCaret(ed: Editor) {
    if (!hasCaret(ed)) return;
    const { anchor, head } = ed.state.selection;
    onCursor({ kind: "caret", from: anchor, to: head });
  }

  useEffect(() => {
    if (!editor) return;
    const onFocus = () => shareCaret(editor);
    const onBlur = () => onCursor(undefined);
    editor.on("focus", onFocus);
    editor.on("blur", onBlur);
    return () => {
      editor.off("focus", onFocus);
      editor.off("blur", onBlur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, onCursor]);

  useEffect(() => {
    if (editor && !editor.isDestroyed) setRemoteCursors(editor.view, cursors);
  }, [editor, cursors]);

  async function flush(ed: Editor) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const next = JSON.stringify(ed.getJSON());
    try {
      await onSave(next, ed.getText({ blockSeparator: "\n" }));
      synced.current = next;
      dirty.current = timer.current !== null; // more typing since?
      onStatus("saved");
    } catch {
      onStatus("error");
    }
  }

  // Lets the page save right away (before attaching an inline comment), and add images from
  // the toolbar.
  useEffect(() => {
    // Uploads each image, then puts it in the memo where it was pasted or dropped (or at the
    // cursor). Uploads run one at a time so several images land in order.
    insertImages.current = async (files, at) => {
      if (!editor) return;
      let pos = at ?? editor.state.selection.to;
      for (const [i, file] of files.entries()) {
        onUploadStatus(
          files.length > 1 ? `Uploading image ${i + 1} of ${files.length}…` : "Uploading image…",
        );
        try {
          const { url } = await uploadImage(file);
          pos = Math.min(pos, editor.state.doc.content.size);
          editor
            .chain()
            .insertContentAt(pos, { type: "image", attrs: { src: url, alt: altFrom(file) } })
            .run();
          pos = editor.state.selection.to;
        } catch (e) {
          onUploadStatus(uploadError(e));
          setTimeout(() => onUploadStatus(null), 6000);
          return;
        }
      }
      onUploadStatus(null);
    };
    flushRef.current = editor ? () => flush(editor) : null;
    insertImagesRef.current = editor ? (files) => insertImages.current(files) : null;
  });

  useEffect(() => {
    editor?.setEditable(editable, false); // false: don't emit an update (which would save)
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
    <div
      ref={wrapper}
      className="memo-prose relative"
      onMouseMove={(e) => {
        if (!editor || hasCaret(editor)) return;
        const hit = editor.view.posAtCoords({ left: e.clientX, top: e.clientY });
        if (hit) onCursor({ kind: "pointer", from: hit.pos, to: hit.pos });
      }}
      onMouseLeave={() => {
        if (editor && !hasCaret(editor)) onCursor(undefined);
      }}
      onClick={(e) => {
        const el = (e.target as HTMLElement).closest("[data-comment-id]");
        const id = el?.getAttribute("data-comment-id");
        if (id) onAnchorClick(id);
      }}
    >
      <EditorContent editor={editor} />
    </div>
  );
}

// A file name like "IMG_2041.png" says nothing; "chart of trade volume.png" might.
function altFrom(file: File) {
  const name = file.name.replace(/\.[a-z0-9]+$/i, "");
  return /^(image|img|screenshot|screen shot|pasted|clipboard)[\W_\d]/i.test(`${name} `)
    ? ""
    : name;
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
