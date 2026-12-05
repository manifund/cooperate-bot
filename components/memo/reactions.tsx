"use client";

import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

// Named reacts, from the handoff (a draft list; tune here).
export const REACTS = [
  { kind: "agree", label: "agree" },
  { kind: "crux", label: "crux" },
  { kind: "citation", label: "citation needed" },
  { kind: "trade", label: "would trade on this" },
] as const;
type Kind = (typeof REACTS)[number]["kind"];

export type Reaction = {
  commentId: Id<"memoComments"> | null;
  kind: string;
  profileId: Id<"profiles">;
  name: string;
};

export function ReactChips({
  memoId,
  commentId,
  reactions,
  myProfileId,
  canReact,
  small = false,
}: {
  memoId: Id<"memos">;
  commentId?: Id<"memoComments">;
  reactions: Reaction[];
  myProfileId?: Id<"profiles">;
  canReact: boolean;
  small?: boolean;
}) {
  const toggle = useMutation(api.memos.toggleReaction);
  // On comments, show only reacts someone used, plus the ones you can add.
  const shown =
    small && !canReact ? REACTS.filter((r) => reactions.some((x) => x.kind === r.kind)) : REACTS;
  if (shown.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2 font-sans">
      {shown.map(({ kind, label }) => {
        const who = reactions.filter((r) => r.kind === kind);
        const mine = who.some((r) => r.profileId === myProfileId);
        return (
          <button
            key={kind}
            type="button"
            disabled={!canReact}
            aria-pressed={mine}
            title={
              who.length
                ? who.map((r) => r.name).join(", ")
                : canReact
                  ? undefined
                  : "Accepted attendees can react"
            }
            onClick={() => toggle({ memoId, commentId, kind: kind as Kind })}
            className={`border-ink rounded-full border-[1.5px] ${
              small ? "px-2.5 py-0.5 text-xs" : "px-3.5 py-2 text-sm"
            } ${mine ? "bg-ink text-white" : "text-ink enabled:hover:border-agent bg-white"} disabled:cursor-default`}
          >
            {label}
            {who.length > 0 && <span className="ml-1.5 tabular-nums opacity-70">{who.length}</span>}
          </button>
        );
      })}
    </div>
  );
}
