"use client";

import type { Editor } from "@tiptap/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { useCallback, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Thread, Composer, type Comment } from "./comments";
import { MemoEditor, type Selection } from "./editor";
import { Reactions } from "./reactions";

export function MemoPage({ id }: { id: string }) {
  const memo = useQuery(api.memos.get, { id });
  const me = useQuery(api.profiles.me);
  if (memo === undefined) return <main className="min-h-screen" />;
  if (memo === null)
    return (
      <main className="mx-auto max-w-3xl px-5 py-16">
        <p>
          This memo doesn&apos;t exist.{" "}
          <Link href="/memos" className="underline">
            See all memos
          </Link>
          .
        </p>
      </main>
    );
  return (
    <Memo
      key={memo._id}
      memo={memo}
      canEdit={!!me?.canParticipate}
      myProfileId={me?.profile?._id}
      isAdmin={!!me?.isAdmin}
      signedIn={!!me}
    />
  );
}

type MemoDoc = NonNullable<
  ReturnType<typeof useQuery<typeof api.memos.get>>
>;

function Memo({
  memo,
  canEdit,
  myProfileId,
  isAdmin,
  signedIn,
}: {
  memo: MemoDoc;
  canEdit: boolean;
  myProfileId?: Id<"profiles">;
  isAdmin: boolean;
  signedIn: boolean;
}) {
  const discussion = useQuery(api.memos.discussion, { memoId: memo._id });
  const save = useMutation(api.memos.save);
  const addComment = useMutation(api.memos.comment);
  const remove = useMutation(api.memos.remove);
  const router = useRouter();

  const editorRef = useRef<Editor | null>(null);
  const flushRef = useRef<(() => Promise<void>) | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [pending, setPending] = useState<Selection | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [anchors, setAnchors] = useState<string[]>([]);
  const [showResolved, setShowResolved] = useState(false);

  const onSave = useCallback(
    async (body: string, text: string) => {
      await save({ id: memo._id, body, text });
    },
    [memo._id, save],
  );

  const comments = useMemo(() => discussion?.comments ?? [], [discussion]);
  const roots = comments.filter((c) => !c.parentId);
  const repliesTo = (id: Id<"memoComments">) =>
    comments.filter((c) => c.parentId === id);

  // Inline threads in document order; ones whose text was deleted go last.
  const inline = roots
    .filter((c) => c.anchorId)
    .sort(
      (a, b) =>
        rank(anchors, a.anchorId!) - rank(anchors, b.anchorId!) ||
        a._creationTime - b._creationTime,
    );
  const openInline = inline.filter((c) => !c.resolved);
  const resolvedInline = inline.filter((c) => c.resolved);
  const bottom = roots.filter((c) => !c.anchorId);

  async function startInlineComment() {
    if (!selection) return;
    setPending(selection);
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
    await addComment({
      memoId: memo._id,
      body,
      anchorId,
      quote: pending.quote,
    });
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
    document
      .getElementById(`thread-${anchorId}`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  // Highlight the text of open threads; the active one more strongly.
  const highlightCss = openInline
    .map(
      (c) =>
        `[data-comment-id="${CSS.escape(c.anchorId!)}"]{background:${
          c.anchorId === active ? "#f2c14e" : "#fbe9b7"
        };cursor:pointer}`,
    )
    .join("\n");

  const updated = new Date(memo.updatedAt).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  return (
    <main className="mx-auto grid max-w-6xl gap-10 px-5 py-10 lg:grid-cols-[minmax(0,1fr)_320px]">
      <style>{highlightCss}</style>
      <article className="min-w-0">
        <Link href="/memos" className="text-sm text-canopy-soft">
          All memos
        </Link>
        <div className="mt-3 rounded-3xl bg-paper px-6 py-8 shadow-[0_1px_0_#d3e2d9] sm:px-12 sm:py-12">
          <Title memoId={memo._id} title={memo.title} editable={canEdit} />
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-canopy-soft">
            {memo.sourceUrl ? (
              <span>
                Summary of{" "}
                <a href={memo.sourceUrl} className="text-leaf underline" rel="noopener noreferrer">
                  {memo.sourceAuthor ? `${memo.sourceAuthor}'s post` : "the original"}
                </a>
              </span>
            ) : memo.author && !memo.author.bot ? (
              <span className="flex items-center gap-1.5">
                <Avatar name={memo.author.name} image={memo.author.image} size={20} />
                {memo.author.name}
              </span>
            ) : (
              <span>Open for an author</span>
            )}
            <span>
              Edited {updated}
              {memo.editor && !memo.editor.bot ? ` by ${memo.editor.name}` : ""}
            </span>
          </p>

          <div className="relative mt-8">
            <MemoEditor
              body={memo.body}
              editable={canEdit}
              onSave={onSave}
              onReady={(e) => (editorRef.current = e)}
              onSelect={setSelection}
              onAnchorClick={focusThread}
              onAnchorsChange={setAnchors}
              flushRef={flushRef}
            />
            {canEdit && selection && !pending && (
              <button
                onMouseDown={(e) => e.preventDefault()}
                onClick={startInlineComment}
                style={{ top: selection.top }}
                className="absolute right-0 z-20 rounded-full sm:-right-8 sm:translate-x-full bg-canopy px-3 py-1.5 text-sm text-sky shadow-lg hover:bg-leaf sm:-right-8"
              >
                Comment
              </button>
            )}
          </div>
        </div>

        <section className="mt-10">
          <Reactions
            memoId={memo._id}
            reactions={discussion?.reactions.filter((r) => !r.commentId) ?? []}
            myProfileId={myProfileId}
            canReact={canEdit}
          />
          <h2 className="mt-10 text-xl font-semibold">Discussion</h2>
          {bottom.length === 0 && (
            <p className="mt-2 text-canopy-soft">
              No comments below the memo yet.
            </p>
          )}
          <ul className="mt-4 space-y-4">
            {bottom.map((c) => (
              <li key={c._id}>
                <Thread
                  root={c as Comment}
                  replies={repliesTo(c._id) as Comment[]}
                  canReply={canEdit}
                  myProfileId={myProfileId}
                  reactions={discussion?.reactions ?? []}
                />
              </li>
            ))}
          </ul>
          {canEdit ? (
            <div className="mt-6">
              <Composer
                placeholder="Add to the discussion"
                onSubmit={(body) => addComment({ memoId: memo._id, body }).then(() => {})}
              />
            </div>
          ) : (
            <JoinNote signedIn={signedIn} />
          )}
          {(isAdmin || (myProfileId && memo.authorId === myProfileId)) && (
            <button
              onClick={async () => {
                if (!confirmDelete()) return;
                await remove({ id: memo._id });
                router.push("/memos");
              }}
              className="mt-12 text-sm text-warn underline"
            >
              Delete this memo
            </button>
          )}
        </section>
      </article>

      <aside className="lg:sticky lg:top-[72px] lg:max-h-[calc(100dvh-90px)] lg:self-start lg:overflow-y-auto">
        <h2 className="text-lg font-semibold">Inline comments</h2>
        {pending && (
          <div className="mt-4 rounded-2xl border-2 border-sun bg-paper p-4">
            <blockquote className="border-l-2 border-sun pl-3 font-serif text-canopy-soft line-clamp-3">
              {pending.quote}
            </blockquote>
            <div className="mt-3">
              <Composer
                autoFocus
                placeholder="Your comment"
                onSubmit={submitInline}
                onCancel={() => setPending(null)}
              />
            </div>
          </div>
        )}
        {openInline.length === 0 && !pending && (
          <p className="mt-2 text-sm text-canopy-soft">
            {canEdit
              ? "Select text in the memo to comment on it."
              : "None yet."}
          </p>
        )}
        <ul className="mt-4 space-y-3">
          {openInline.map((c) => (
            <li key={c._id} id={`thread-${c.anchorId}`}>
              <Thread
                root={c as Comment}
                replies={repliesTo(c._id) as Comment[]}
                canReply={canEdit}
                myProfileId={myProfileId}
                reactions={discussion?.reactions ?? []}
                active={active === c.anchorId}
                orphaned={!anchors.includes(c.anchorId!)}
                onFocus={() => focusAnchor(c.anchorId!)}
              />
            </li>
          ))}
        </ul>
        {resolvedInline.length > 0 && (
          <div className="mt-6">
            <button
              onClick={() => setShowResolved(!showResolved)}
              className="text-sm text-canopy-soft underline"
            >
              {showResolved ? "Hide" : "Show"} {resolvedInline.length} resolved
            </button>
            {showResolved && (
              <ul className="mt-3 space-y-3 opacity-75">
                {resolvedInline.map((c) => (
                  <li key={c._id}>
                    <Thread
                      root={c as Comment}
                      replies={repliesTo(c._id) as Comment[]}
                      canReply={canEdit}
                      myProfileId={myProfileId}
                      reactions={discussion?.reactions ?? []}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </aside>
    </main>
  );
}

function rank(order: string[], id: string) {
  const i = order.indexOf(id);
  return i === -1 ? Number.MAX_SAFE_INTEGER : i;
}

function confirmDelete() {
  return window.confirm("Delete this memo and all its comments?");
}

function JoinNote({ signedIn }: { signedIn: boolean }) {
  return (
    <p className="mt-6 rounded-xl bg-mist/60 px-4 py-3 text-canopy-soft">
      {signedIn ? (
        <>
          Commenting opens once your{" "}
          <Link href="/#rsvp" className="underline">
            RSVP
          </Link>{" "}
          is accepted.
        </>
      ) : (
        <>
          <Link href="/sign-in" className="underline">
            Sign in
          </Link>{" "}
          and RSVP to comment. Accepted attendees can edit and comment.
        </>
      )}
    </p>
  );
}

function Title({
  memoId,
  title,
  editable,
}: {
  memoId: Id<"memos">;
  title: string;
  editable: boolean;
}) {
  const save = useMutation(api.memos.save);
  const [draft, setDraft] = useState<string | null>(null);
  const cls =
    "w-full bg-transparent text-[clamp(1.9rem,4vw,2.75rem)] leading-tight font-bold tracking-[-0.02em] [font-stretch:88%]";
  if (!editable) return <h1 className={cls}>{title}</h1>;
  return (
    <h1>
      <textarea
        rows={1}
        value={draft ?? title}
        onChange={(e) => setDraft(e.target.value.replace(/\n/g, ""))}
        onBlur={async () => {
          if (draft !== null && draft.trim() && draft !== title)
            await save({ id: memoId, title: draft });
          setDraft(null);
        }}
        aria-label="Memo title"
        className={`${cls} field-sizing-content resize-none focus:outline-none`}
      />
    </h1>
  );
}
