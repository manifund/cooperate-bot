"use client";

import { useEditorState, type Editor } from "@tiptap/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toggleLink } from "@/components/chat-editor";
import {
  BoldIcon,
  BulletListIcon,
  HeadingIcon,
  ImageIcon,
  ItalicIcon,
  LinkIcon,
  NumberedListIcon,
  QuoteIcon,
  StrikeIcon,
  ToolButton,
} from "@/components/format-icons";
import { HereNow } from "@/components/here-now";
import { api } from "@/convex/_generated/api";
import { useSeededQuery } from "@/lib/seeded-query";
import type { Id } from "@/convex/_generated/dataModel";
import { isSitePage } from "@/lib/memo-path";
import { displayTime, slotOf } from "@/lib/schedule";
import { usePresence, type Crowd } from "@/lib/presence";
import { when, type Comment } from "./comments";
import { MemoEditor, type SaveStatus, type Selection } from "./editor";
import { MemoSidebar, memoLabel } from "./memo-sidebar";
import type { RemoteCursor } from "./presence-cursors";
import { AuthorNames, AuthorsEditor, ClaimMemo, authorsOf } from "./authors";
import { AgentTab, CommentsList, SidePanelTabs } from "./side-panel";
import { useMarkSeen } from "@/components/notifications";

type MemoDoc = NonNullable<ReturnType<typeof useQuery<typeof api.memos.get>>>;

// One memo, as the homepage (Memo 00, "home") or as a working doc ("doc").
// Both share the reader, inline comments, and reacts.
export function MemoView({ memo, variant }: { memo: MemoDoc; variant: "home" | "doc" }) {
  const me = useSeededQuery(api.profiles.me);
  const discussion = useSeededQuery(api.memos.discussion, { memoId: memo._id });
  const addComment = useMutation(api.memos.comment);

  const canParticipate = !!me?.canParticipate;
  const canEditBody = canParticipate && (!isSitePage(memo) || !!me?.isAdmin);
  const myProfileId = me?.profile?._id;

  const editorRef = useRef<Editor | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const flushRef = useRef<(() => Promise<void>) | null>(null);
  const insertImagesRef = useRef<((files: File[]) => void) | null>(null);
  const [upload, setUpload] = useState<string | null>(null);
  const [mode, setMode] = useState<"editing" | "reading">("editing");
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [pending, setPending] = useState<Selection | null>(null);
  const [active, setActive] = useState<string | null>(null);
  // Read off the stored body until the editor reports them, so the server render agrees.
  const [anchors, setAnchors] = useState<string[]>(() => bodyAnchorIds(memo.body));
  const [tab, setTab] = useState<"comments" | "agent">("comments");

  const editable = canEditBody && mode === "editing";

  // The homepage and /memos/home are the same room: an organizer editing the homepage
  // shows up, caret and all, for everyone reading it.
  const presence = usePresence(`memo:${memo._id}`);
  useMarkSeen((n) => n.memoId === memo._id);
  const cursors = useMemo(
    () =>
      presence.others.flatMap((r): RemoteCursor[] =>
        r.name && r.cursor ? [{ session: r.session, name: r.name, cursor: r.cursor }] : [],
      ),
    [presence.others],
  );

  const comments = useMemo(() => (discussion?.comments ?? []) as Comment[], [discussion]);
  const reactions = discussion?.reactions ?? [];
  const repliesTo = (id: Id<"memoComments">) => comments.filter((c) => c.parentId === id);
  const rank = (id?: string) => {
    const i = id ? anchors.indexOf(id) : -1;
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  const threads = comments
    .filter((c) => !c.parentId)
    .sort((a, b) => rank(a.anchorId) - rank(b.anchorId) || a._creationTime - b._creationTime);
  const openInline = threads.filter((c) => c.anchorId && !c.resolved);

  // Commenting on a selection needs the anchor mark written into the doc, so it's for
  // people who can edit this memo. On the homepage others comment on the whole memo.
  const canCommentInline = canEditBody;

  function startInline() {
    if (!selection) return;
    setPending(selection);
    setTab("comments");
    setActive(null);
  }

  async function submitInline(body: string) {
    const editor = editorRef.current;
    if (!pending || !editor) return;
    const anchorId = crypto.randomUUID();
    editor
      .chain()
      .setTextSelection({ from: pending.from, to: pending.to })
      .setMark("comment", { id: anchorId })
      .run();
    await flushRef.current?.();
    await addComment({ memoId: memo._id, body, anchorId, quote: pending.quote });
    setPending(null);
    setActive(anchorId);
  }

  function focusAnchor(anchorId: string) {
    setActive(anchorId);
    document
      .querySelector(`[data-comment-id="${CSS.escape(anchorId)}"]`)
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  function focusThread(anchorId: string) {
    setActive(anchorId);
    setTab("comments");
    document
      .getElementById(`thread-${anchorId}`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  // Links from notifications end in #c-<anchorId>: open that thread.
  const hashFocus = useRef<(id: string) => void>(null);
  useEffect(() => {
    hashFocus.current = (id) => {
      focusThread(id);
      focusAnchor(id);
    };
  });
  useEffect(() => {
    const go = () => {
      const m = /^#c-(.+)$/.exec(window.location.hash);
      if (m) setTimeout(() => hashFocus.current?.(decodeURIComponent(m[1])), 300);
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);

  // Where a margin card wants to sit: level with its highlight, or with the selection
  // being commented on. Viewport coordinates; the margin converts them.
  const locate = useCallback(
    (key: string) => {
      if (key === "pending") {
        const view = editorRef.current?.view;
        if (!pending || !view) return null;
        try {
          return view.coordsAtPos(pending.from).top;
        } catch {
          return null;
        }
      }
      const el = document.querySelector(`[data-comment-id="${CSS.escape(key)}"]`);
      return el ? el.getBoundingClientRect().top : null;
    },
    [pending],
  );

  // Clicking anywhere but a card or a highlight puts the active thread down.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (!t?.closest?.("[data-card], [data-comment-id]")) setActive(null);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  // Pink highlights for open human threads; the active one stronger.
  const highlightCss = openInline
    .map(
      (c) =>
        `[data-comment-id="${quoted(c.anchorId!)}"]{background:${
          c.anchorId === active ? "#FFB3C8" : "#FFD1DE"
        };border-bottom:2px solid #FF5C8A;cursor:pointer}`,
    )
    .join("\n");

  const editorEl = (
    <div className="relative">
      <MemoEditor
        key={editable ? "edit" : "read"}
        memoId={memo._id}
        body={memo.body}
        canEdit={canEditBody}
        editable={editable}
        onReady={(e) => {
          editorRef.current = e;
          setEditor(e);
        }}
        onSelect={setSelection}
        onAnchorClick={focusThread}
        onAnchorsChange={setAnchors}
        onStatus={setStatus}
        onUploadStatus={setUpload}
        flushRef={flushRef}
        cursors={cursors}
        onCursor={presence.setCursor}
        insertImagesRef={insertImagesRef}
      />
      {canCommentInline && selection && !pending && (
        <button
          onMouseDown={(e) => e.preventDefault()}
          onClick={startInline}
          style={{ top: selection.top - 4 }}
          className="bg-human text-ink hover:bg-human-tint-2 absolute right-0 z-20 rounded-lg px-3 py-1.5 font-sans text-sm font-bold shadow-sm xl:-right-6 xl:translate-x-full"
        >
          Comment
        </button>
      )}
    </div>
  );

  const commentsList = (only: "inline" | "general") => (
    <CommentsList
      only={only}
      locate={only === "inline" ? locate : undefined}
      reacts={variant !== "home"}
      threads={threads}
      repliesTo={repliesTo}
      anchors={anchors}
      active={active}
      pending={pending}
      canComment={canParticipate}
      myProfileId={myProfileId}
      reactions={reactions}
      onFocusAnchor={focusAnchor}
      onSubmitPending={submitInline}
      onCancelPending={() => setPending(null)}
      onSubmitGeneral={(body) => addComment({ memoId: memo._id, body }).then(() => {})}
      showFilters={variant === "doc" && only === "inline"}
      emptyNote={<JoinNote me={me} canEdit={canCommentInline} />}
    />
  );

  if (variant === "home")
    return (
      <div className="mx-auto grid max-w-[1360px] gap-12 px-5 pt-10 sm:px-8 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,700px)_minmax(260px,1fr)]">
        <style>{highlightCss}</style>
        <aside aria-label="Event" className="flex flex-col gap-7">
          <div className="hidden lg:block">
            <MemoSidebar variant="home" current={memo.slug} />
          </div>
        </aside>
        <article className="min-w-0">
          <h1 className="mb-7 text-[clamp(52px,5.4vw,92px)] leading-[0.92] font-black tracking-[-0.045em]">
            {memo.title}
          </h1>
          {/* The row is kept even when nobody else is here, so it appearing moves nothing. */}
          <div className="-mt-3 mb-7 h-6">
            <HereNow crowd={presence.crowd} />
          </div>
          {editorEl}
          {me?.isAdmin && (
            <p className="text-muted mt-6 text-base">
              <Link href={`/memos/${memo.slug}`} className="text-ink underline">
                Edit this page
              </Link>
            </p>
          )}
          <PublicNote />
          <section aria-label="Comments" className="mt-6">
            {commentsList("general")}
          </section>
        </article>
        <aside aria-label="Margin comments">{commentsList("inline")}</aside>
        <div className="lg:hidden">
          <MemoSidebar variant="home" current={memo.slug} />
        </div>
      </div>
    );

  return (
    <div>
      <style>{highlightCss}</style>
      <DocHeader
        memo={memo}
        canEdit={canEditBody}
        mode={mode}
        setMode={setMode}
        myProfileId={myProfileId}
        isAdmin={!!me?.isAdmin}
        crowd={presence.crowd}
        status={editable ? status : "saved"}
      />
      <div className="grid lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)_380px]">
        <aside className="border-line hidden border-r p-5 lg:block">
          <MemoSidebar variant="doc" current={memo.slug} />
        </aside>
        <section className="min-w-0">
          {editable && editor && (
            <Toolbar
              editor={editor}
              upload={upload}
              onImages={(files) => insertImagesRef.current?.(files)}
            />
          )}
          <article className="mx-auto max-w-[760px] px-5 py-10 sm:px-10">
            <Title id={memo._id} title={memo.title} editable={editable} />
            <Byline
              memo={memo}
              myProfileId={myProfileId}
              isAdmin={!!me?.isAdmin}
              canParticipate={canParticipate}
            />
            <div className="mt-8">{editorEl}</div>
            <PublicNote />
            {(canParticipate || threads.some((t) => !t.anchorId)) && (
              <section aria-label="Comments on the whole memo" className="mt-10">
                {commentsList("general")}
              </section>
            )}
            <DeleteMemo memo={memo} myProfileId={myProfileId} isAdmin={!!me?.isAdmin} />
          </article>
        </section>
        <aside className="border-line border-t xl:border-t-0 xl:border-l">
          <SidePanelTabs tab={tab} onTab={setTab} count={openInline.length} />
          <div className="p-5">
            {tab === "comments" ? commentsList("inline") : <AgentTab slug={memo.slug} />}
          </div>
        </aside>
      </div>
    </div>
  );
}

// Comment anchor ids in the stored body (ProseMirror JSON), in document order.
function bodyAnchorIds(body: string) {
  const ids: string[] = [];
  const walk = (n: {
    marks?: { type: string; attrs?: { id?: string } }[];
    content?: unknown[];
  }) => {
    for (const m of n.marks ?? [])
      if (m.type === "comment" && m.attrs?.id && !ids.includes(m.attrs.id)) ids.push(m.attrs.id);
    for (const c of n.content ?? []) walk(c as typeof n);
  };
  try {
    walk(JSON.parse(body));
  } catch {}
  return ids;
}

// For a quoted attribute selector. Unlike CSS.escape it also runs on the server, so the
// cached homepage renders its highlights.
const quoted = (s: string) => s.replace(/["\\]/g, "\\$&");

// Shown at the bottom of every memo, above the comments on the whole memo.
function PublicNote() {
  return (
    <aside
      aria-label="Public memo"
      className="border-agent-tint-2 bg-agent-tint mt-10 flex gap-3 rounded-xl border px-4 py-3 font-sans text-sm"
    >
      <span aria-hidden className="bg-agent mt-1.5 size-2 shrink-0 rounded-full" />
      <div>
        <p className="text-agent-text font-bold">Public memo</p>
        <p className="text-ink mt-0.5">
          Almost all of{" "}
          <a href="https://cooperate.bot" className="text-agent-text underline">
            cooperate.bot
          </a>{" "}
          is public - readable by any human and LLM.
        </p>
      </div>
    </aside>
  );
}

function JoinNote({
  me,
  canEdit,
}: {
  me: ReturnType<typeof useQuery<typeof api.profiles.me>>;
  canEdit: boolean;
}): ReactNode {
  if (canEdit) return "No comments yet. Select text in the memo to comment on it.";
  if (me?.canParticipate) return "No comments yet.";
  if (me)
    return (
      <>
        No comments yet. You can comment once your{" "}
        <Link href="/rsvp" className="underline">
          RSVP
        </Link>{" "}
        is accepted.
      </>
    );
  return (
    <>
      No comments yet.{" "}
      <Link href="/rsvp" className="underline">
        Request an invite
      </Link>{" "}
      to comment and react.
    </>
  );
}

function DocHeader({
  memo,
  canEdit,
  mode,
  setMode,
  myProfileId,
  isAdmin,
  crowd,
  status,
}: {
  memo: MemoDoc;
  canEdit: boolean;
  mode: "editing" | "reading";
  setMode: (m: "editing" | "reading") => void;
  myProfileId?: Id<"profiles">;
  isAdmin: boolean;
  crowd: Crowd;
  status: SaveStatus;
}) {
  const publish = useMutation(api.memos.publish);
  const canPublish = memo.draft && (authorsOf(memo).some((a) => a._id === myProfileId) || isAdmin);
  return (
    <div className="border-line flex flex-wrap items-center gap-4 border-b px-5 py-3 sm:px-8">
      <p className="min-w-0 truncate text-[17px]">
        <Link href="/memos" className="text-muted no-underline">
          Memos
        </Link>{" "}
        <span className="text-muted">/</span>{" "}
        {memo.draft ? memo.title : memoLabel({ ...memo, home: !!memo.home })}
      </p>
      <div className="ml-auto flex items-center gap-4">
        <EditedAt memo={memo} status={status} />
        <HereNow crowd={crowd} />
        {canEdit && (
          <label className="text-muted flex items-center gap-2">
            Mode
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as "editing" | "reading")}
              className="border-line text-ink rounded-lg border-[1.5px] bg-white px-3 py-2"
            >
              <option value="editing">Editing</option>
              <option value="reading">Reading</option>
            </select>
          </label>
        )}
        {canPublish && (
          <button
            onClick={() => publish({ id: memo._id })}
            className="bg-ink hover:bg-agent rounded-lg px-5 py-2.5 font-bold text-white"
          >
            Publish memo
          </button>
        )}
      </div>
    </div>
  );
}

// "Edited 15m ago", like Notion's header; "Saving…" while this person's edits are in flight.
function EditedAt({ memo, status }: { memo: MemoDoc; status: SaveStatus }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  if (status === "error")
    return (
      <span className="text-reject" aria-live="polite">
        Not saved. Check your connection.
      </span>
    );
  if (status === "saving")
    return (
      <span className="text-muted" aria-live="polite">
        Saving…
      </span>
    );
  const full = new Date(memo.updatedAt).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const by = memo.editor && !memo.editor.bot ? ` by ${memo.editor.name}` : "";
  return (
    <span className="text-muted whitespace-nowrap" title={`Edited ${full}${by}`}>
      Edited {when(memo.updatedAt)}
    </span>
  );
}

function Toolbar({
  editor,
  upload,
  onImages,
}: {
  editor: Editor;
  upload: string | null;
  onImages: (files: File[]) => void;
}) {
  const c = () => editor.chain().focus();
  const picker = useRef<HTMLInputElement>(null);
  const uploading = !!upload?.endsWith("…");
  const on = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      strike: e.isActive("strike"),
      link: e.isActive("link"),
      heading: e.isActive("heading", { level: 2 }),
      bulletList: e.isActive("bulletList"),
      orderedList: e.isActive("orderedList"),
      blockquote: e.isActive("blockquote"),
    }),
  });
  return (
    <div className="border-line sticky top-0 z-10 flex flex-wrap items-center gap-0.5 border-b bg-white/95 px-4 py-1.5 backdrop-blur sm:px-9">
      <ToolButton
        label="Add an image (or paste or drop one into the memo)"
        onClick={() => picker.current?.click()}
      >
        <ImageIcon />
      </ToolButton>
      <input
        ref={picker}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) onImages(files);
        }}
      />
      <span className="bg-line mx-1 h-5 w-px" />
      <ToolButton label="Bold (⌘B)" active={on.bold} onClick={() => c().toggleBold().run()}>
        <BoldIcon />
      </ToolButton>
      <ToolButton label="Italic (⌘I)" active={on.italic} onClick={() => c().toggleItalic().run()}>
        <ItalicIcon />
      </ToolButton>
      <ToolButton label="Strikethrough" active={on.strike} onClick={() => c().toggleStrike().run()}>
        <StrikeIcon />
      </ToolButton>
      <ToolButton label="Link (⌘K)" active={on.link} onClick={() => toggleLink(editor)}>
        <LinkIcon />
      </ToolButton>
      <ToolButton
        label="Heading"
        active={on.heading}
        onClick={() => c().toggleHeading({ level: 2 }).run()}
      >
        <HeadingIcon />
      </ToolButton>
      <ToolButton
        label="Bulleted list"
        active={on.bulletList}
        onClick={() => c().toggleBulletList().run()}
      >
        <BulletListIcon />
      </ToolButton>
      <ToolButton
        label="Numbered list"
        active={on.orderedList}
        onClick={() => c().toggleOrderedList().run()}
      >
        <NumberedListIcon />
      </ToolButton>
      <ToolButton label="Quote" active={on.blockquote} onClick={() => c().toggleBlockquote().run()}>
        <QuoteIcon />
      </ToolButton>
      <span
        className={`ml-auto text-sm ${upload && !uploading ? "text-reject" : "text-muted"}`}
        aria-live="polite"
      >
        {upload}
      </span>
    </div>
  );
}

function Byline({
  memo,
  myProfileId,
  isAdmin,
  canParticipate,
}: {
  memo: MemoDoc;
  myProfileId?: Id<"profiles">;
  isAdmin: boolean;
  canParticipate: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const isAuthor = !!myProfileId && authorsOf(memo).some((a) => a._id === myProfileId);
  const canEditAuthors = !memo.sourceUrl && !isSitePage(memo) && (isAdmin || isAuthor);
  const memos = useQuery(api.memos.list);
  const session = memos && slotOf(memos, memo.slug);
  const parts: ReactNode[] = [];
  if (memo.sourceUrl)
    parts.push(
      <span key="src">
        Summary of{" "}
        <a href={memo.sourceUrl} className="underline" rel="noopener noreferrer">
          {memo.sourceAuthor ? `${memo.sourceAuthor}’s post` : "the original"}
        </a>
      </span>,
    );
  else
    parts.push(
      <span key="a" className="inline-flex flex-wrap items-center gap-1.5">
        {authorsOf(memo).length ? <AuthorNames authors={authorsOf(memo)} /> : "Open for an author"}
        {!authorsOf(memo).length && canParticipate && !isSitePage(memo) && (
          <ClaimMemo id={memo._id} />
        )}
        {canEditAuthors && !editing && (
          <button onClick={() => setEditing(true)} className="text-muted underline">
            {isAdmin ? "Assign" : "Add co-author"}
          </button>
        )}
      </span>,
    );
  if (session)
    parts.push(
      <span key="s">
        session {displayTime(session.time)}, {session.room}
        {session.remote && (
          <>
            , remote:{" "}
            <a
              href={session.remote}
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              join on Google Meet
            </a>
          </>
        )}
      </span>,
    );
  return (
    <>
      <p className="text-muted mt-3 flex flex-wrap items-center gap-x-1.5">
        {parts.map((p, i) => (
          <span key={i} className="inline-flex items-center gap-1.5">
            {i > 0 && <span aria-hidden="true">·</span>}
            {p}
          </span>
        ))}
      </p>
      {editing && canEditAuthors && (
        <AuthorsEditor
          id={memo._id}
          authors={authorsOf(memo)}
          myProfileId={myProfileId}
          isAdmin={isAdmin}
          onDone={() => setEditing(false)}
        />
      )}
    </>
  );
}

function Title({ id, title, editable }: { id: Id<"memos">; title: string; editable: boolean }) {
  const save = useMutation(api.memos.save);
  const [draft, setDraft] = useState<string | null>(null);
  const cls =
    "w-full bg-transparent text-[clamp(2.25rem,4.5vw,3.6rem)] leading-[1.02] font-black tracking-[-0.04em]";
  if (!editable) return <h1 className={cls}>{title}</h1>;
  return (
    <h1>
      <textarea
        rows={1}
        value={draft ?? title}
        onChange={(e) => setDraft(e.target.value.replace(/\n/g, ""))}
        onBlur={async () => {
          if (draft !== null && draft.trim() && draft !== title) await save({ id, title: draft });
          setDraft(null);
        }}
        aria-label="Memo title"
        className={`${cls} field-sizing-content resize-none focus:outline-none`}
      />
    </h1>
  );
}

function DeleteMemo({
  memo,
  myProfileId,
  isAdmin,
}: {
  memo: MemoDoc;
  myProfileId?: Id<"profiles">;
  isAdmin: boolean;
}) {
  const remove = useMutation(api.memos.remove);
  const router = useRouter();
  if (isSitePage(memo) || !(isAdmin || authorsOf(memo).some((a) => a._id === myProfileId)))
    return null;
  return (
    <button
      onClick={async () => {
        if (!window.confirm("Delete this memo and all its comments?")) return;
        await remove({ id: memo._id });
        router.push("/memos");
      }}
      className="text-reject mt-12 text-sm underline"
    >
      Delete this memo
    </button>
  );
}
