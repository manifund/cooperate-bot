"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { Avatar } from "@/components/avatar";
import { memoHref, memoLabel } from "@/components/memo/memo-sidebar";
import { api } from "@/convex/_generated/api";

export default function Memos() {
  const memos = useQuery(api.memos.list);
  const me = useQuery(api.profiles.me);
  return (
    <main className="mx-auto max-w-4xl px-5 py-12 sm:px-8">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <h1 className="text-5xl font-black tracking-[-0.04em]">Memos</h1>
          <p className="text-muted mt-3 max-w-xl">
            Each session starts with silent reading of one of these. Anyone can read; accepted
            attendees can edit, comment and react.
          </p>
        </div>
        {me?.canParticipate && (
          <Link
            href="/memos/new"
            className="border-ink ml-auto rounded-lg border-[1.5px] border-dashed px-4 py-2.5 font-medium no-underline"
          >
            + New memo
          </Link>
        )}
      </div>
      <ul className="divide-line border-line mt-10 divide-y border-y">
        {memos?.map((m) => (
          <li key={m._id}>
            <Link href={memoHref(m)} className="group hover:text-ink block py-5 no-underline">
              <h2 className="group-hover:text-agent text-xl font-bold">
                {m.number === undefined && m.sourceUrl ? `↳ mirror: ${m.title}` : memoLabel(m)}
                {m.draft && <span className="text-agent-text ml-2 text-sm font-normal">draft</span>}
              </h2>
              <p className="text-muted mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                {m.sourceAuthor ? (
                  <span>Summary of {m.sourceAuthor}’s post</span>
                ) : m.author && !m.author.bot ? (
                  <span className="flex items-center gap-1.5">
                    <Avatar name={m.author.name} image={m.author.image} size={18} />
                    {m.author.name}
                  </span>
                ) : m.home ? (
                  <span>The homepage</span>
                ) : (
                  <span>Open for an author</span>
                )}
                <span>{m.words} words</span>
                <span>{m.commentCount === 1 ? "1 comment" : `${m.commentCount} comments`}</span>
              </p>
              {m.excerpt && (
                <p className="text-muted mt-2 line-clamp-2 font-serif text-[1.05rem]">
                  {m.excerpt}
                </p>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
