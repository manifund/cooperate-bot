"use client";

import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useState, type KeyboardEvent } from "react";
import { Avatar } from "@/components/avatar";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { Reactions, type Reaction } from "./reactions";

export type Comment = Doc<"memoComments"> & {
  author: { name: string; image?: string } | null;
};

export function Thread({
  root,
  replies,
  canReply,
  myProfileId,
  reactions,
  active = false,
  orphaned = false,
  onFocus,
}: {
  root: Comment;
  replies: Comment[];
  canReply: boolean;
  myProfileId?: Id<"profiles">;
  reactions: Reaction[];
  active?: boolean;
  orphaned?: boolean;
  onFocus?: () => void;
}) {
  const comment = useMutation(api.memos.comment);
  const setResolved = useMutation(api.memos.setResolved);
  const [replying, setReplying] = useState(false);
  return (
    <div
      onClick={onFocus}
      className={`rounded-2xl border bg-paper p-4 ${
        active ? "border-sun shadow-[0_0_0_3px_#fbe9b7]" : "border-mist"
      } ${onFocus ? "cursor-pointer" : ""}`}
    >
      {root.quote && (
        <blockquote className="mb-3 border-l-2 border-sun pl-3 font-serif text-sm text-canopy-soft line-clamp-2">
          {root.quote}
          {orphaned && <span className="block not-italic">(text was removed)</span>}
        </blockquote>
      )}
      <CommentBody c={root} myProfileId={myProfileId} reactions={reactions} canReact={canReply} />
      {replies.map((r) => (
        <div key={r._id} className="mt-3 border-t border-mist pt-3">
          <CommentBody c={r} myProfileId={myProfileId} reactions={reactions} canReact={canReply} />
        </div>
      ))}
      {canReply && (
        <div className="mt-3 flex gap-3 text-sm" onClick={(e) => e.stopPropagation()}>
          {replying ? (
            <div className="w-full">
              <Composer
                autoFocus
                placeholder="Reply"
                onSubmit={async (body) => {
                  await comment({ memoId: root.memoId, body, parentId: root._id });
                  setReplying(false);
                }}
                onCancel={() => setReplying(false)}
              />
            </div>
          ) : (
            <>
              <button onClick={() => setReplying(true)} className="text-leaf">
                Reply
              </button>
              {root.anchorId && (
                <button
                  onClick={() => setResolved({ id: root._id, resolved: !root.resolved })}
                  className="text-canopy-soft"
                >
                  {root.resolved ? "Reopen" : "Resolve"}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function CommentBody({
  c,
  myProfileId,
  reactions,
  canReact,
}: {
  c: Comment;
  myProfileId?: Id<"profiles">;
  reactions: Reaction[];
  canReact: boolean;
}) {
  const del = useMutation(api.memos.deleteComment);
  const mine = reactions.filter((r) => r.commentId === c._id);
  return (
    <div>
      <div className="flex items-center gap-2 text-sm">
        <Avatar name={c.author?.name ?? "?"} image={c.author?.image} size={22} />
        <span className="font-semibold">{c.author?.name ?? "Someone"}</span>
        <time className="text-canopy-soft">
          {new Date(c._creationTime).toLocaleString([], {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
          })}
        </time>
        {myProfileId === c.authorId && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              void del({ id: c._id });
            }}
            className="ml-auto text-xs text-canopy-soft hover:text-warn"
          >
            Delete
          </button>
        )}
      </div>
      <p className="mt-1.5 font-serif leading-snug whitespace-pre-wrap">{c.body}</p>
      {(mine.length > 0 || canReact) && (
        <div className="mt-2" onClick={(e) => e.stopPropagation()}>
          <Reactions
            memoId={c.memoId}
            commentId={c._id}
            reactions={mine}
            myProfileId={myProfileId}
            canReact={canReact}
            compact
          />
        </div>
      )}
    </div>
  );
}

export function Composer({
  placeholder,
  onSubmit,
  onCancel,
  autoFocus,
}: {
  placeholder: string;
  onSubmit: (body: string) => Promise<void>;
  onCancel?: () => void;
  autoFocus?: boolean;
}) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!body.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(body);
      setBody("");
    } catch (e) {
      setError(e instanceof ConvexError ? String(e.data) : "Couldn't post. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void submit();
    }
    if (e.key === "Escape") onCancel?.();
  }

  return (
    <div>
      <textarea
        autoFocus={autoFocus}
        rows={2}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className="field-sizing-content min-h-16 w-full resize-none rounded-xl border border-mist bg-paper px-3 py-2 font-serif focus:border-leaf focus:outline-none"
      />
      {error && <p className="text-sm text-warn">{error}</p>}
      <div className="mt-2 flex gap-2">
        <button
          onClick={submit}
          disabled={busy || !body.trim()}
          className="rounded-full bg-canopy px-4 py-1.5 text-sm text-sky hover:bg-leaf disabled:opacity-50"
        >
          Comment
        </button>
        {onCancel && (
          <button onClick={onCancel} className="rounded-full px-3 py-1.5 text-sm text-canopy-soft hover:bg-mist">
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
