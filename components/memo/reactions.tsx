"use client";

import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

export const EMOJI = ["👍", "❤️", "💡", "🤔", "🎯"];

export type Reaction = {
  commentId: Id<"memoComments"> | null;
  emoji: string;
  profileId: Id<"profiles">;
  name: string;
};

// Reactions on the memo itself (commentId unset) or on one comment.
export function Reactions({
  memoId,
  commentId,
  reactions,
  myProfileId,
  canReact,
  compact = false,
}: {
  memoId: Id<"memos">;
  commentId?: Id<"memoComments">;
  reactions: Reaction[];
  myProfileId?: Id<"profiles">;
  canReact: boolean;
  compact?: boolean;
}) {
  const toggle = useMutation(api.memos.toggleReaction);
  const shown = compact
    ? EMOJI.filter((e) => reactions.some((r) => r.emoji === e)).concat(
        canReact && !reactions.some((r) => r.emoji === "👍") ? ["👍"] : [],
      )
    : EMOJI;
  return (
    <div className="flex flex-wrap gap-1.5">
      {shown.map((emoji) => {
        const who = reactions.filter((r) => r.emoji === emoji);
        const mine = who.some((r) => r.profileId === myProfileId);
        return (
          <button
            key={emoji}
            disabled={!canReact}
            title={who.map((r) => r.name).join(", ") || undefined}
            onClick={() => toggle({ memoId, commentId, emoji })}
            className={`flex items-center gap-1 rounded-full border text-sm ${
              compact ? "px-2 py-0.5" : "px-3 py-1"
            } ${
              mine
                ? "border-leaf bg-leaf-light"
                : "border-mist bg-paper enabled:hover:border-leaf"
            } disabled:cursor-default`}
          >
            <span>{emoji}</span>
            {who.length > 0 && <span className="tabular-nums">{who.length}</span>}
          </button>
        );
      })}
    </div>
  );
}
