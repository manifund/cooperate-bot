"use client";

import { useState, type ReactNode } from "react";
import type { Id } from "@/convex/_generated/dataModel";
import { Composer, Thread, type Comment } from "./comments";
import type { Reaction } from "./reactions";

export type Pending = { quote: string };

type Filter = "open" | "humans" | "agents" | "resolved";

// The comments column: inline threads in document order, then general comments.
// "inline" shows only comments on text; "general" only whole-memo comments and the box.
export function CommentsList({
  threads,
  repliesTo,
  anchors,
  active,
  pending,
  canComment,
  myProfileId,
  reactions,
  onFocusAnchor,
  onSubmitPending,
  onCancelPending,
  onSubmitGeneral,
  showFilters,
  emptyNote,
  only,
  reacts = true,
}: {
  threads: Comment[];
  repliesTo: (id: Id<"memoComments">) => Comment[];
  anchors: string[];
  active: string | null;
  pending: Pending | null;
  canComment: boolean;
  myProfileId?: Id<"profiles">;
  reactions: Reaction[];
  onFocusAnchor: (anchorId: string) => void;
  onSubmitPending: (body: string) => Promise<void>;
  onCancelPending: () => void;
  onSubmitGeneral: (body: string) => Promise<void>;
  showFilters: boolean;
  emptyNote: ReactNode;
  only?: "inline" | "general";
  reacts?: boolean;
}) {
  const [filter, setFilter] = useState<Filter>("open");
  const shown = threads
    .filter((c) => (only === "inline" ? !!c.anchorId : only === "general" ? !c.anchorId : true))
    .filter((c) =>
      filter === "resolved" ? c.resolved : filter === "agents" ? false : !c.resolved,
    );

  return (
    <div className="flex flex-col gap-4">
      {showFilters && (
        <div className="flex flex-wrap gap-2">
          {(["open", "humans", "agents", "resolved"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className="border-line aria-pressed:border-ink aria-pressed:bg-ink rounded-full border-[1.5px] px-3.5 py-1.5 text-sm capitalize aria-pressed:text-white"
            >
              {f}
            </button>
          ))}
        </div>
      )}

      {pending && (
        <div className="border-human bg-human-tint rounded-[14px] border-[1.5px] p-4">
          <p className="text-muted mb-2 text-sm">
            On “{pending.quote.length > 60 ? pending.quote.slice(0, 60) + "…" : pending.quote}”
          </p>
          <Composer
            autoFocus
            placeholder="Your comment"
            onSubmit={onSubmitPending}
            onCancel={onCancelPending}
          />
        </div>
      )}

      {shown.length === 0 && !pending && only !== "general" && (
        <p className="text-muted text-[15px]">
          {filter === "agents"
            ? "No agent comments yet. Agents will post here, labelled with whose they are."
            : filter === "resolved"
              ? "Nothing resolved yet."
              : emptyNote}
        </p>
      )}

      {shown.map((c) => (
        <div key={c._id} id={c.anchorId ? `thread-${c.anchorId}` : undefined}>
          <Thread
            root={c}
            replies={repliesTo(c._id)}
            canReply={canComment}
            myProfileId={myProfileId}
            reactions={reactions}
            active={!!c.anchorId && active === c.anchorId}
            orphaned={!!c.anchorId && !anchors.includes(c.anchorId)}
            reacts={reacts}
            onFocus={c.anchorId ? () => onFocusAnchor(c.anchorId!) : undefined}
          />
        </div>
      ))}

      {canComment && filter !== "resolved" && only !== "inline" && (
        <label className="flex flex-col gap-1.5 font-medium">
          Add a comment
          <Composer placeholder="Say something about the whole memo" onSubmit={onSubmitGeneral} />
        </label>
      )}
    </div>
  );
}

// The tabs above the comments on a memo page.
export function SidePanelTabs({
  tab,
  onTab,
  count,
}: {
  tab: "comments" | "agent";
  onTab: (t: "comments" | "agent") => void;
  count: number;
}) {
  const t = (id: "comments" | "agent", label: string) => (
    <button
      role="tab"
      aria-selected={tab === id}
      onClick={() => onTab(id)}
      className="aria-selected:border-agent flex-1 border-b-[3px] border-transparent px-3 py-3.5 font-bold"
    >
      {label}
    </button>
  );
  return (
    <div role="tablist" className="border-line flex border-b">
      {t("comments", count ? `Comments (${count})` : "Comments")}
      {t("agent", "Your agent")}
    </div>
  );
}

export function AgentTab({ slug }: { slug: string }) {
  const site = typeof window === "undefined" ? "https://cooperate.bot" : window.location.origin;
  return (
    <div className="flex flex-col gap-4 text-[15px] leading-normal">
      <div className="border-agent rounded-[14px] border-[1.5px] p-4">
        <p className="font-bold">Your AI can read along now</p>
        <p className="text-muted mt-1">Everything here is public, in formats models read well.</p>
        <ul className="mt-3 flex flex-col gap-2 font-mono text-[13px]">
          <li>
            <a href={`/memos/${slug}.md`} className="text-agent-text underline">
              {site}/memos/{slug}.md
            </a>
          </li>
          <li>
            <a href="/llms.txt" className="text-agent-text underline">
              {site}/llms.txt
            </a>
          </li>
        </ul>
      </div>
      <p className="text-muted">
        Next: an MCP server, so your Claude or ChatGPT can draft comments for you to approve, or
        post under its own name. Others will always see whose agent it is.
      </p>
      <a href="/agents" className="underline">
        How agents take part
      </a>
    </div>
  );
}
