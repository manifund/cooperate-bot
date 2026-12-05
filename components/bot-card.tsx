"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { useState, useTransition } from "react";
import { closeImprovement, mergeImprovement } from "@/app/improvements/actions";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { ImprovementCard } from "@/convex/improvements";
import { Linkify } from "./linkify";

const STATUS: Record<ImprovementCard["status"], string> = {
  queued: "Queued",
  running: "Working",
  answered: "Answered",
  pr: "Waiting for review",
  merged: "Shipped",
  closed: "Closed",
  failed: "Failed",
  superseded: "Continued below",
};

// The bot's reply to a @bot message: a live checklist while it works, then the result.
export function BotCardById({ id }: { id: Id<"improvements"> }) {
  const card = useQuery(api.improvements.card, { id });
  const me = useQuery(api.profiles.me);
  if (!card) return <p className="text-muted text-sm">…</p>;
  return <BotCard card={card} isAdmin={!!me?.isAdmin} />;
}

export function BotCard({ card, isAdmin }: { card: ImprovementCard; isAdmin: boolean }) {
  const live = card.status === "queued" || card.status === "running";
  // A plain answer reads like a chat message.
  if (card.status === "answered" && card.files.length === 0)
    return (
      <div>
        <p className="font-serif text-[1.05rem] leading-snug break-words whitespace-pre-wrap">
          <Linkify text={card.summary ?? ""} />
        </p>
        <Link
          href={`/improvements/${card.number}`}
          className="text-muted font-mono text-xs no-underline"
        >
          run #{card.number}
        </Link>
      </div>
    );
  const steps = live ? card.steps.slice(-8) : card.steps;
  return (
    <div className="border-line bg-surface-2 mt-1 max-w-xl rounded-xl border px-4 py-3 text-[15px]">
      <p className="flex flex-wrap items-center gap-x-2 text-sm">
        <Link href={`/improvements/${card.number}`} className="font-mono no-underline">
          #{card.number}
        </Link>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
            card.status === "merged"
              ? "bg-accept-tint text-accept"
              : card.status === "failed"
                ? "bg-reject-tint text-reject"
                : "bg-agent-tint text-agent-text"
          }`}
        >
          {STATUS[card.status]}
        </span>
        {card.title && <span className="font-medium">{card.title}</span>}
      </p>
      {(live || card.status === "failed") && (
        <details open={live} className="mt-2">
          <summary className="text-muted cursor-pointer text-sm">
            {card.steps.length} step{card.steps.length === 1 ? "" : "s"}
          </summary>
          <ul className="mt-1 space-y-0.5 text-sm">
            {steps.map((s, i) => (
              <li key={i} className="flex gap-2">
                <span aria-hidden className="w-4 shrink-0 text-center">
                  {s.state === "done" ? "✓" : s.state === "failed" ? "✕" : <Spinner />}
                </span>
                <span className={s.state === "active" ? "" : "text-muted"}>{s.label}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {card.summary && (
        <p className="mt-2 font-serif text-[1.05rem] leading-snug whitespace-pre-wrap">
          <Linkify text={card.summary} />
        </p>
      )}
      {card.error && <p className="text-reject mt-2 text-sm">{card.error}</p>}
      {(card.prUrl || card.previewUrl) && (
        <p className="mt-2 flex flex-wrap gap-x-4 text-sm">
          {card.prUrl && (
            <a href={card.prUrl} target="_blank" rel="noreferrer" className="underline">
              PR #{card.prNumber}
            </a>
          )}
          {card.previewUrl && card.status === "pr" && (
            <a href={card.previewUrl} target="_blank" rel="noreferrer" className="underline">
              Preview
            </a>
          )}
        </p>
      )}
      {card.status === "pr" && card.verdict && (
        <p className="text-muted mt-1 text-sm">
          An organizer will look at it: {card.verdict.replace(/^review: /, "")}.
        </p>
      )}
      {card.status === "pr" && isAdmin && <AdminButtons id={card._id} />}
    </div>
  );
}

function AdminButtons({ id }: { id: Id<"improvements"> }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (action: typeof mergeImprovement) =>
    start(async () => {
      setError(null);
      const res = await action(id);
      if (!res.ok) setError(res.error);
    });
  return (
    <div className="mt-3 flex items-center gap-2">
      <button
        disabled={pending}
        onClick={() => run(mergeImprovement)}
        className="bg-ink rounded-full px-3 py-1 text-sm text-white disabled:opacity-50"
      >
        Merge
      </button>
      <button
        disabled={pending}
        onClick={() => run(closeImprovement)}
        className="border-line rounded-full border px-3 py-1 text-sm disabled:opacity-50"
      >
        Close
      </button>
      {error && <span className="text-reject text-sm">{error}</span>}
    </div>
  );
}

function Spinner() {
  return (
    <span className="border-agent inline-block h-3 w-3 animate-spin rounded-full border-2 border-t-transparent align-middle" />
  );
}
