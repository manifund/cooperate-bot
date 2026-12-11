"use client";

import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { Avatar } from "@/components/avatar";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { EmojiPicker } from "@/components/reactions";
import { REACTS, ReactChips, type Reaction } from "./reactions";

export type Comment = Doc<"memoComments"> & {
  author: { name: string; image?: string } | null;
};

// Comments an agent wrote over MCP carry the agent's name. Human comments are pink, agents' blue.
export const agentOf = (c: Comment) =>
  "agentName" in c && typeof c.agentName === "string" ? c.agentName : undefined;

// "just now", "5m", "3h", then a date: like a doc's comment margin.
export function when(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(t).toLocaleDateString([], { month: "short", day: "numeric" });
}

// A comment thread, as a card in the margin (or under the memo for whole-memo comments).
export function Thread({
  root,
  replies,
  canReply,
  myProfileId,
  reactions,
  active = false,
  orphaned = false,
  reacts = true,
  onFocus,
}: {
  root: Comment;
  replies: Comment[];
  canReply: boolean;
  myProfileId?: Id<"profiles">;
  reactions: Reaction[];
  active?: boolean;
  orphaned?: boolean;
  reacts?: boolean;
  onFocus?: () => void;
}) {
  const comment = useMutation(api.memos.comment);
  const setResolved = useMutation(api.memos.setResolved);
  const [replying, setReplying] = useState(false);
  const [expanded, setExpanded] = useState(false);
  // Like Notion: an idle thread with 2+ replies shows its first and last comment, clamped.
  const collapsed = !active && !expanded && !replying && replies.length >= 2;
  const shown = collapsed ? replies.slice(-1) : replies;
  const agent = !!agentOf(root);
  const anchored = !!root.anchorId;
  const showComposer = canReply && !root.resolved && (active || replying);
  return (
    <div
      onClick={onFocus}
      className={`group/thread rounded-xl border bg-white p-3.5 text-[14px] leading-normal transition-[box-shadow,translate,border-color] ${
        active
          ? `${agent ? "border-agent" : "border-human"} shadow-[0_6px_24px_rgba(0,0,0,0.12)] xl:-translate-x-2`
          : "border-line shadow-[0_1px_3px_rgba(0,0,0,0.06)] hover:shadow-[0_2px_10px_rgba(0,0,0,0.09)]"
      } ${root.resolved ? "opacity-60" : ""} ${onFocus && !active ? "cursor-pointer" : ""}`}
    >
      {root.quote && (
        <p
          className={`text-muted mb-3 line-clamp-2 border-l-[3px] pl-2.5 font-serif text-[13px] ${
            agent ? "border-agent" : "border-human"
          }`}
        >
          {root.quote}
          {orphaned && <span className="font-sans italic"> (text removed)</span>}
        </p>
      )}
      <CommentBody
        c={root}
        clamp={collapsed}
        line={replies.length > 0}
        myProfileId={myProfileId}
        reactions={reacts ? reactions : []}
        canReact={reacts && canReply}
        actions={
          canReply && anchored ? (
            <IconButton
              label={root.resolved ? "Reopen" : "Resolve"}
              onClick={() => setResolved({ id: root._id, resolved: !root.resolved })}
              always={active}
            >
              {root.resolved ? (
                <path d="M4 10a6 6 0 1 0 2-4.5M4 3v3h3" />
              ) : (
                <path d="M4.5 10.5l3.5 3.5 7.5-8" />
              )}
            </IconButton>
          ) : null
        }
      />
      {collapsed && (
        <div className="relative pl-[30px]">
          <span className="bg-line absolute top-0 bottom-0 left-[9.5px] w-px" />
          <button
            onClick={() => setExpanded(true)}
            className="text-muted hover:text-ink pt-2 pb-1 text-[13px] font-medium"
          >
            Show {replies.length - 1} {replies.length - 1 === 1 ? "reply" : "replies"}
          </button>
        </div>
      )}
      {shown.map((r, i) => (
        <div key={r._id} className={collapsed ? "pt-1.5" : "pt-2.5"}>
          <CommentBody
            c={r}
            clamp={collapsed}
            line={i < shown.length - 1}
            myProfileId={myProfileId}
            reactions={reacts ? reactions : []}
            canReact={reacts && canReply}
          />
        </div>
      ))}
      {showComposer ? (
        <div className="mt-3" onClick={(e) => e.stopPropagation()}>
          <Composer
            autoFocus={replying}
            compact
            placeholder="Reply…"
            submitLabel="Reply"
            onSubmit={async (body) => {
              await comment({ memoId: root.memoId, body, parentId: root._id });
              setReplying(false);
            }}
            onCancel={replying ? () => setReplying(false) : undefined}
          />
        </div>
      ) : (
        canReply &&
        !root.resolved &&
        !anchored && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setReplying(true);
            }}
            className="text-muted hover:text-ink mt-2 text-[13px] font-medium"
          >
            Reply
          </button>
        )
      )}
    </div>
  );
}

function IconButton({
  label,
  onClick,
  always = false,
  children,
}: {
  label: string;
  onClick: (e: ReactMouseEvent<HTMLButtonElement>) => void;
  always?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick(e);
      }}
      className={`text-muted hover:bg-surface hover:text-ink rounded-full p-1.5 focus-visible:opacity-100 ${
        always ? "" : "opacity-0 group-hover/thread:opacity-100"
      }`}
    >
      <svg
        viewBox="0 0 20 20"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </svg>
    </button>
  );
}

function CommentBody({
  c,
  clamp = false,
  line = false,
  myProfileId,
  reactions,
  canReact,
  actions,
}: {
  c: Comment;
  clamp?: boolean;
  line?: boolean;
  myProfileId?: Id<"profiles">;
  reactions: Reaction[];
  canReact: boolean;
  actions?: ReactNode;
}) {
  const del = useMutation(api.memos.deleteComment);
  const [picker, setPicker] = useState<DOMRect | null>(null);
  const toggle = useMutation(api.memos.toggleReaction);
  const mine = reactions.filter((r) => r.commentId === c._id);
  const agentName = agentOf(c);
  return (
    <div>
      <div className="flex h-7 items-center gap-2.5">
        <Avatar name={c.author?.name ?? "?"} image={c.author?.image} size={20} />
        <p className="flex min-w-0 flex-1 items-baseline gap-1.5 leading-tight">
          <span className={`truncate font-semibold ${agentName ? "text-agent-text" : ""}`}>
            {c.author?.name ?? "Someone"}
            {agentName && `’s ${agentName}`}
          </span>
          <span className="text-muted shrink-0 text-xs">{when(c._creationTime)}</span>
        </p>
        <div className="-mr-1.5 flex shrink-0 items-center">
          {canReact && (
            <IconButton
              label="React"
              onClick={(e) => setPicker(e.currentTarget.getBoundingClientRect())}
              always={!!picker}
            >
              <circle cx="10" cy="10" r="7" />
              <path d="M7.2 11.8a3.4 3.4 0 0 0 5.6 0M7.5 8h.01M12.5 8h.01" />
            </IconButton>
          )}
          {myProfileId === c.authorId && (
            <IconButton
              label="Delete"
              onClick={() => {
                if (window.confirm("Delete this comment?")) void del({ id: c._id });
              }}
            >
              <path d="M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6" />
            </IconButton>
          )}
          {actions}
        </div>
      </div>
      <div className="relative pl-[30px]">
        {line && <span className="bg-line absolute top-0 -bottom-2.5 left-[9.5px] w-px" />}
        <p className={`break-words whitespace-pre-wrap ${clamp ? "line-clamp-3" : ""}`}>{c.body}</p>
        {mine.length > 0 && (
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
      {picker && (
        <EmojiPicker
          anchor={picker}
          named={REACTS}
          onPick={(kind) => void toggle({ memoId: c.memoId, commentId: c._id, kind })}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  );
}

export function Composer({
  placeholder,
  onSubmit,
  onCancel,
  autoFocus,
  compact = false,
  submitLabel = "Comment",
}: {
  placeholder: string;
  onSubmit: (body: string) => Promise<void>;
  onCancel?: () => void;
  autoFocus?: boolean;
  compact?: boolean;
  submitLabel?: string;
}) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  // @mentions: suggest people while typing a name after @.
  const attendees = useQuery(api.profiles.attendees);
  const [caret, setCaret] = useState(0);
  const [picked, setPicked] = useState(0);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const token = /(?:^|[^\p{L}\p{N}_@])@([^\s@]*(?: [^\s@]*)?)$/u.exec(body.slice(0, caret));
  const tokenAt = token ? caret - token[1].length - 1 : null;
  const q = token?.[1].toLowerCase() ?? "";
  const options =
    token && tokenAt !== dismissed
      ? (attendees ?? [])
          .filter((p) => {
            const name = p.name.toLowerCase();
            return name.startsWith(q) || name.split(/\s+/).some((w) => w.startsWith(q));
          })
          .slice(0, 5)
      : [];
  const open = options.length > 0 && !(options.length === 1 && options[0].name === token?.[1]);
  const active = Math.min(picked, options.length - 1);

  function choose(name: string) {
    if (tokenAt === null) return;
    const next = `${body.slice(0, tokenAt)}@${name} ${body.slice(caret)}`;
    const at = tokenAt + name.length + 2;
    setBody(next);
    setCaret(at);
    setPicked(0);
    requestAnimationFrame(() => box.current?.setSelectionRange(at, at));
  }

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
    if (open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const n = options.length;
        setPicked((active + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
        return;
      }
      if ((e.key === "Enter" && !e.metaKey && !e.ctrlKey) || e.key === "Tab") {
        e.preventDefault();
        choose(options[active].name);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setDismissed(tokenAt);
        return;
      }
    }
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void submit();
    }
    if (e.key === "Escape") onCancel?.();
  }

  return (
    <div className="relative">
      <textarea
        ref={box}
        autoFocus={autoFocus}
        rows={1}
        value={body}
        onChange={(e) => {
          setBody(e.target.value);
          setCaret(e.target.selectionStart);
          setPicked(0);
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className={`border-line focus:border-ink field-sizing-content w-full resize-none rounded-full border bg-white px-3.5 py-2 text-[14px] focus:rounded-[10px] focus:outline-none ${
          compact ? "min-h-9" : "min-h-10"
        } ${body ? "rounded-[10px]" : ""}`}
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          className="border-line absolute inset-x-0 z-20 mt-1 rounded-xl border bg-white py-1 shadow-[0_8px_30px_rgba(0,0,0,0.14)]"
        >
          {options.map((p, i) => (
            <li
              key={p._id}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(p.name);
              }}
              onMouseEnter={() => setPicked(i)}
              className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 text-[14px] ${
                i === active ? "bg-surface" : ""
              }`}
            >
              <Avatar name={p.name} image={p.image} size={20} />
              <span className="truncate">{p.name}</span>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="text-reject text-sm">{error}</p>}
      {(body.trim() || onCancel) && (
        <div className="mt-2 flex justify-end gap-1.5">
          {onCancel && (
            <button
              onClick={onCancel}
              className="text-muted hover:text-ink rounded-full px-3 py-1.5 text-[13px] font-medium"
            >
              Cancel
            </button>
          )}
          <button
            onClick={submit}
            disabled={busy || !body.trim()}
            className="bg-ink hover:bg-agent rounded-full px-4 py-1.5 text-[13px] font-bold text-white disabled:opacity-40"
          >
            {submitLabel}
          </button>
        </div>
      )}
    </div>
  );
}
