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
  all = false,
  onPicked,
}: {
  memoId: Id<"memos">;
  commentId?: Id<"memoComments">;
  reactions: Reaction[];
  myProfileId?: Id<"profiles">;
  canReact: boolean;
  small?: boolean;
  all?: boolean;
  onPicked?: () => void;
}) {
  const toggle = useMutation(api.memos.toggleReaction);
  // On comments, show only reacts someone used, unless the picker is open ("all").
  const shown =
    small && !all ? REACTS.filter((r) => reactions.some((x) => x.kind === r.kind)) : REACTS;
  if (shown.length === 0) return null;
  return (
    <div className={`flex flex-wrap font-sans ${small ? "gap-1.5" : "gap-2"}`}>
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
            onClick={() => {
              void toggle({ memoId, commentId, kind: kind as Kind });
              onPicked?.();
            }}
            className={`rounded-full ${
              small
                ? "border px-2.5 py-0.5 text-xs"
                : "border-ink border-[1.5px] px-3.5 py-2 text-sm"
            } ${
              mine
                ? "border-ink bg-ink text-white"
                : `text-ink enabled:hover:border-agent bg-white ${small ? "border-line" : ""}`
            } disabled:cursor-default`}
          >
            {label}
            {who.length > 0 && <span className="ml-1.5 tabular-nums opacity-70">{who.length}</span>}
          </button>
        );
      })}
    </div>
  );
}
