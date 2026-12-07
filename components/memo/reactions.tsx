"use client";

import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { ReactionChips } from "@/components/reactions";

// Named reacts, from the handoff (a draft list; tune here). Any emoji works too.
export const REACTS = [
  { kind: "agree", label: "agree" },
  { kind: "crux", label: "crux" },
  { kind: "citation", label: "citation needed" },
  { kind: "trade", label: "would trade on this" },
] as const;
const LABELS = new Map<string, string>(REACTS.map((r) => [r.kind, r.label]));
export const reactLabel = (kind: string) => LABELS.get(kind);

export type Reaction = {
  commentId: Id<"memoComments"> | null;
  kind: string;
  profileId: Id<"profiles">;
  name: string;
};

// On a memo: the named reacts as big buttons, then emoji reactions and a button to add one.
// On a comment (small): chips for whatever people used; its React button opens the picker.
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
  const react = (kind: string) => void toggle({ memoId, commentId, kind });
  const items = reactions.map((r) => ({ key: r.kind, profileId: r.profileId, name: r.name }));

  if (small)
    return (
      <div className="flex flex-wrap gap-1.5 font-sans">
        <ReactionChips
          reactions={items}
          myProfileId={myProfileId}
          canReact={canReact}
          onToggle={react}
          labelFor={reactLabel}
          named={REACTS}
        />
      </div>
    );

  return (
    <div className="flex flex-wrap items-center gap-2 font-sans">
      {REACTS.map(({ kind, label }) => {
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
            onClick={() => react(kind)}
            className={`border-ink rounded-full border-[1.5px] px-3.5 py-2 text-sm ${
              mine ? "bg-ink text-white" : "text-ink enabled:hover:border-agent bg-white"
            } disabled:cursor-default`}
          >
            {label}
            {who.length > 0 && <span className="ml-1.5 tabular-nums opacity-70">{who.length}</span>}
          </button>
        );
      })}
      <ReactionChips
        reactions={items.filter((r) => !LABELS.has(r.key))}
        myProfileId={myProfileId}
        canReact={canReact}
        onToggle={react}
        size="lg"
      />
    </div>
  );
}
