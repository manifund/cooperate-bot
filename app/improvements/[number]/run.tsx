"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { BotCard } from "@/components/bot-card";
import { api } from "@/convex/_generated/api";

// One @bot run: its card, then the full log of what the agent did.
export function Run({ number }: { number: number }) {
  const run = useQuery(api.improvements.get, Number.isInteger(number) ? { number } : "skip");
  const me = useQuery(api.profiles.me);
  if (run === null || !Number.isInteger(number))
    return <p className="text-muted mx-auto max-w-3xl px-5 py-12">No run #{number}.</p>;
  if (!run) return null;
  return (
    <main className="mx-auto max-w-3xl px-5 py-12">
      <Link href="/improvements" className="text-muted text-sm no-underline">
        ← Every run
      </Link>
      <h1 className="mt-2 text-3xl font-bold">Run #{run.number}</h1>
      <p className="text-muted mt-2">
        {run.requester?.name ?? "Someone"} in{" "}
        <Link href={run.threadHref} className="underline">
          #{run.channel ?? "chat"}
        </Link>
        {run.model ? ` · ${run.model}` : ""}
      </p>
      <blockquote className="border-line mt-4 border-l-2 pl-4 font-serif whitespace-pre-wrap">
        {run.request}
      </blockquote>
      <div className="mt-4">
        <BotCard card={run} isAdmin={!!me?.isAdmin} />
      </div>
      <h2 className="mt-10 text-lg font-semibold">Log</h2>
      {run.logs.length === 0 && <p className="text-muted mt-2">Nothing logged.</p>}
      <ol className="mt-2 space-y-1 font-mono text-xs">
        {run.logs.map((l) => (
          <li
            key={l._id}
            className={`break-words whitespace-pre-wrap ${
              l.kind === "step"
                ? "pt-2 font-sans text-sm font-semibold"
                : l.kind === "error"
                  ? "text-reject"
                  : l.kind === "text"
                    ? "font-serif text-sm"
                    : "text-muted"
            }`}
          >
            {l.kind === "tool" || l.kind === "shell" || l.kind === "result"
              ? l.text.slice(0, 1500)
              : l.text}
          </li>
        ))}
      </ol>
    </main>
  );
}
