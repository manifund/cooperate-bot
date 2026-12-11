"use client";

import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import type { AnyExtension, Content, JSONContent } from "@tiptap/core";
import { renderToReactElement } from "@tiptap/static-renderer/pm/react";
import { useTiptapSync } from "@convex-dev/prosemirror-sync/tiptap";
import { sendableSteps } from "prosemirror-collab";
import { useEffect, useRef, type RefObject } from "react";
import { api } from "@/convex/_generated/api";
import type { Cursor } from "@/lib/presence";
import { imageFiles, uploadError, useUploadImage } from "@/lib/upload-image";
import { CommentMark } from "./comment-mark";
import { JoinLists } from "./join-lists";
import { isMemoText, LinkHover } from "./link-hover";
import { ScheduleWidget, SessionGrid } from "./schedule-widget";
import { PresenceCursors, setRemoteCursors, type RemoteCursor } from "./presence-cursors";

export type Selection = { from: number; to: number; quote: string; top: number };
export type SaveStatus = "saved" | "saving" | "error";

type Props = {
  memoId: string;
  body: string;
  canEdit: boolean;
  editable: boolean;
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
};

// The memo body, edited together live. Each keystroke becomes ProseMirror steps that the
// sync extension sends to Convex (convex/collab.ts), which orders and rebases them, so
// simultaneous edits merge instead of overwriting each other. Other people's carets and
// pointers are drawn in (presence-cursors.ts), and this person's go out through onCursor.
//
// Until the memo's sync doc has loaded (or for a memo written before live editing, until an
// editor opens it and creates one), the stored body shows read-only.
export function MemoEditor(props: Props) {
  const { memoId, body, canEdit, onStatus } = props;
  const sync = useTiptapSync(api.collab, memoId, {
    onSyncError: (e) => {
      console.error("Memo sync failed", e);
      onStatus("error");
    },
  });
  const missing = !sync.isLoading && sync.initialContent === null;
  const create = sync.create;
  useEffect(() => {
    if (missing && canEdit && create) void create(parse(body)).catch(() => {}); // a race with another editor is fine
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missing, canEdit]);

  if (sync.initialContent !== null && sync.extension)
    return <Body key="live" {...props} content={sync.initialContent} sync={sync.extension} />;
  return <Body key="static" {...props} editable={false} content={parse(body)} sync={null} />;
}

function Body({
  body,
  content,
  sync,
  editable,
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
}: Props & { content: Content; sync: AnyExtension | null }) {
  const wrapper = useRef<HTMLDivElement>(null);
  const uploadImage = useUploadImage();
  // Pasted and dropped images; the editor's handlers are set once, so they read this ref.
  const insertImages = useRef<(files: File[], at?: number) => void>(() => {});

  const editor = useEditor({
    immediatelyRender: false,
    editable,
    extensions: [...memoExtensions(), PresenceCursors, ...(sync ? [sync] : [])],
    content,
    editorProps: {
      handleClick: (view, _pos, event) => {
        const a = (event.target as HTMLElement).closest("a[href]");
        if (!view.editable || event.button !== 0 || !a || !isMemoText(a)) return false;
        window.open((a as HTMLAnchorElement).href, "_blank", "noopener");
        return true;
      },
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
    onUpdate: ({ editor }) => onAnchorsChange(anchorIds(editor)),
    // "Saving…" while this person has steps the server hasn't confirmed yet.
    onTransaction: ({ editor }) => {
      if (sync) onStatus(sendableSteps(editor.state) ? "saving" : "saved");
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

  // Resolves once the server has every step this person made (or after a few seconds).
  async function flush(ed: Editor) {
    for (let i = 0; i < 50 && !ed.isDestroyed && sendableSteps(ed.state); i++)
      await new Promise((r) => setTimeout(r, 100));
  }

  // Lets the page wait for the doc to sync (before attaching an inline comment), and add
  // images from the toolbar.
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
    editor?.setEditable(editable, false);
  }, [editor, editable]);

  // The read-only fallback follows the stored body as it changes.
  useEffect(() => {
    if (sync || !editor || editor.isDestroyed) return;
    editor.commands.setContent(parse(body), { emitUpdate: false });
    onAnchorsChange(anchorIds(editor));
  }, [sync, body, editor, onAnchorsChange]);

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
      {editor ? <EditorContent editor={editor} /> : <StaticBody content={content} />}
      {editor && <LinkHover editor={editor} wrapper={wrapper} />}
    </div>
  );
}

function memoExtensions() {
  return [
    // No trailing node: it would have every reader append a paragraph as their own edit.
    StarterKit.configure({
      // Links in the text open on click even while editing (handleClick below); hovering one
      // offers edit and unlink (link-hover.tsx).
      link: { openOnClick: false, autolink: true },
      trailingNode: false,
    }),
    Placeholder.configure({ placeholder: "Start writing your memo…" }),
    CommentMark,
    JoinLists,
    ScheduleWidget,
    Image.configure({ HTMLAttributes: { loading: "lazy" } }),
  ];
}

// The memo as plain HTML, shaped like the editor's own DOM, for the server render and the
// moment before Tiptap mounts. The cached homepage shows its text with no blank flash.
function StaticBody({ content }: { content: Content }) {
  if (!content || typeof content !== "object" || Array.isArray(content)) return null;
  return (
    <div>
      <div className="tiptap ProseMirror" translate="no">
        {renderToReactElement({
          extensions: memoExtensions(),
          content: content as JSONContent,
          options: {
            nodeMapping: {
              // ProseMirror keeps an empty paragraph a line tall with a trailing <br>.
              paragraph: ({ node, children }) => (
                <p>{node.childCount ? children : <br className="ProseMirror-trailingBreak" />}</p>
              ),
              schedule: () => (
                <div className="react-renderer node-schedule">
                  <div
                    data-node-view-wrapper=""
                    className="schedule-view my-6 rounded-2xl font-sans"
                    style={{ whiteSpace: "normal" }}
                  >
                    <SessionGrid />
                  </div>
                </div>
              ),
            },
          },
        })}
      </div>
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
