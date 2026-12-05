"use client";

import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useState, type KeyboardEvent } from "react";
import { Avatar } from "@/components/avatar";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { ReactChips, type Reaction } from "./reactions";

export type Comment = Doc<"memoComments"> & {
  author: { name: string; image?: string } | null;
};

// A comment thread. Human comments are pink; agents' (written over MCP) are blue.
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
  const agent = !!root.agentName;
  return (
    <div
      onClick={onFocus}
      className={`${agent ? "border-agent" : "border-human"} rounded-[14px] border-[1.5px] p-4 text-[15px] leading-normal ${
        root.resolved ? "bg-white opacity-70" : agent ? "bg-agent-tint" : "bg-human-tint"
      } ${active ? (agent ? "ring-agent-tint-2" : "ring-human-tint-2") + " ring-4" : ""} ${onFocus ? "cursor-pointer" : ""}`}
    >
      <CommentBody
        c={root}
        quote={root.quote}
        orphaned={orphaned}
        myProfileId={myProfileId}
        reactions={reactions}
        canReact={canReply}
      />
      {replies.map((r) => (
        <div
          key={r._id}
          className={`${r.agentName ? "border-agent" : "border-human"} mt-3 border-l-2 pl-3`}
        >
          <CommentBody c={r} myProfileId={myProfileId} reactions={reactions} canReact={canReply} />
        </div>
      ))}
      {canReply && (
        <div className="mt-3" onClick={(e) => e.stopPropagation()}>
          {replying ? (
            <Composer
              autoFocus
              placeholder="Reply"
              submitLabel="Reply"
              onSubmit={async (body) => {
                await comment({ memoId: root.memoId, body, parentId: root._id });
                setReplying(false);
              }}
              onCancel={() => setReplying(false)}
            />
          ) : (
            <div className="flex gap-2">
              <button onClick={() => setReplying(true)} className={outlineBtn}>
                Reply
              </button>
              {root.anchorId && (
                <button
                  onClick={() => setResolved({ id: root._id, resolved: !root.resolved })}
                  className={outlineBtn}
                >
                  {root.resolved ? "Reopen" : "Resolve"}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const outlineBtn =
  "rounded-lg border-[1.5px] border-line bg-white px-3.5 py-1.5 text-sm hover:border-ink";

function CommentBody({
  c,
  quote,
  orphaned,
  myProfileId,
  reactions,
  canReact,
}: {
  c: Comment;
  quote?: string;
  orphaned?: boolean;
  myProfileId?: Id<"profiles">;
  reactions: Reaction[];
  canReact: boolean;
}) {
  const del = useMutation(api.memos.deleteComment);
  const mine = reactions.filter((r) => r.commentId === c._id);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <Avatar name={c.author?.name ?? "?"} image={c.author?.image} size={22} />
        <span className={`font-bold ${c.agentName ? "text-agent-text" : ""}`}>
          {c.author?.name ?? "Someone"}
          {c.agentName && `’s ${c.agentName}`}
        </span>
        {quote ? (
          <span className="text-muted min-w-0 truncate text-sm">
            on “{quote.length > 40 ? quote.slice(0, 40) + "…" : quote}”
            {orphaned && " (text removed)"}
          </span>
        ) : (
          <span className={`font-mono text-xs ${c.agentName ? "text-agent-text" : "text-muted"}`}>
            {c.agentName ? "agent" : "human"}
          </span>
        )}
        {myProfileId === c.authorId && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              void del({ id: c._id });
            }}
            className="text-muted hover:text-reject ml-auto text-xs"
          >
            Delete
          </button>
        )}
      </div>
      <p className="mt-2 whitespace-pre-wrap">{c.body}</p>
      {(mine.length > 0 || canReact) && (
        <div className="mt-2" onClick={(e) => e.stopPropagation()}>
          <ReactChips
            memoId={c.memoId}
            commentId={c._id}
            reactions={mine}
            myProfileId={myProfileId}
            canReact={canReact}
            small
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
  submitLabel = "Comment",
}: {
  placeholder: string;
  onSubmit: (body: string) => Promise<void>;
  onCancel?: () => void;
  autoFocus?: boolean;
  submitLabel?: string;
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
        className="border-ink focus:border-agent field-sizing-content min-h-12 w-full resize-none rounded-[10px] border-[1.5px] bg-white px-3 py-2.5 text-[15px] focus:outline-none"
      />
      {error && <p className="text-reject text-sm">{error}</p>}
      {(body.trim() || onCancel) && (
        <div className="mt-2 flex gap-2">
          <button
            onClick={submit}
            disabled={busy || !body.trim()}
            className="bg-ink hover:bg-agent rounded-lg px-4 py-1.5 text-sm font-bold text-white disabled:opacity-40"
          >
            {submitLabel}
          </button>
          {onCancel && (
            <button
              onClick={onCancel}
              className="text-muted hover:text-ink rounded-lg px-3 py-1.5 text-sm"
            >
              Cancel
            </button>
          )}
        </div>
      )}
    </div>
  );
}
