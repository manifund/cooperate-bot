"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { BotCard } from "@/components/bot-card";
import { api } from "@/convex/_generated/api";
import { HELP } from "@/convex/lib/improve";

// Every @bot run, newest first. Public, like the chat they come from.
export default function Improvements() {
  const runs = useQuery(api.improvements.list);
  const me = useQuery(api.profiles.me);
  return (
    <main className="mx-auto max-w-3xl px-5 py-12">
      <h1 className="text-5xl font-black tracking-[-0.04em]">@bot</h1>
      <p className="mt-3 max-w-prose text-muted">
        Mention @bot in any{" "}
        <Link href="/chat/site" className="underline">
          chat
        </Link>{" "}
        channel to ask a question or ask for a change to this site. Changes become pull requests on{" "}
        <a href="https://github.com/manifund/cooperate-bot" className="underline">
          GitHub
        </a>
        ; a review merges the safe ones, and an organizer looks at the rest.
      </p>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {HELP.map(([word, what]) => (
          <div key={word} className="contents">
            <dt className="font-mono">{word}</dt>
            <dd className="text-muted">{what}</dd>
          </div>
        ))}
      </dl>
      {runs?.length === 0 && <p className="mt-10 text-muted">Nothing yet.</p>}
      <ul className="mt-10 space-y-6">
        {runs?.map((r) => (
          <li key={r._id}>
            <p className="text-sm text-muted">
              {r.requester?.name ?? "Someone"} in{" "}
              <Link href={r.threadHref} className="underline">
                #{r.channel ?? "chat"}
              </Link>
              : <span className="text-ink">{r.request.slice(0, 200)}</span>
            </p>
            <BotCard card={r} isAdmin={!!me?.isAdmin} />
          </li>
        ))}
      </ul>
    </main>
  );
}
