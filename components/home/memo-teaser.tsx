"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { event } from "@/lib/event";

export function MemoTeaser() {
  const memos = useQuery(api.memos.list);
  if (memos === undefined)
    return (
      <ul className="mt-6 space-y-3">
        {event.topics.map((t) => (
          <li key={t} className="text-lg text-canopy-soft">
            {t}
          </li>
        ))}
      </ul>
    );
  return (
    <ul className="mt-6 divide-y divide-mist border-y border-mist">
      {memos.slice(0, 6).map((m) => (
        <li key={m._id}>
          <Link
            href={`/memos/${m._id}`}
            className="flex items-baseline gap-3 py-3 no-underline hover:text-leaf"
          >
            <span className="text-lg font-medium">{m.title}</span>
            <span className="ml-auto shrink-0 text-sm text-canopy-soft">
              {m.commentCount === 1 ? "1 comment" : `${m.commentCount} comments`}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
