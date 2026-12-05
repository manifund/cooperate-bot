"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { MemoView } from "@/components/memo/memo-view";
import { api } from "@/convex/_generated/api";
import { event } from "@/lib/event";

// The homepage is Memo 00: the same reader, comments and reacts as any memo.
export default function Home() {
  const memo = useQuery(api.memos.home);
  return (
    <main>
      {memo === undefined ? (
        <div className="min-h-[70vh]" />
      ) : memo === null ? (
        <p className="text-muted mx-auto max-w-2xl px-8 py-20">
          The homepage memo isn’t set up yet. Run <code>bunx convex run seed:all</code>.
        </p>
      ) : (
        <MemoView memo={memo} variant="home" />
      )}
      <UpNext />
      <Footer />
    </main>
  );
}

function UpNext() {
  const memos = useQuery(api.memos.list);
  const title = (slug: string) => memos?.find((m) => m.slug === slug)?.title ?? "";
  const card =
    "flex min-h-[180px] flex-col gap-8 rounded-2xl border-[1.5px] border-ink p-[22px] no-underline";
  return (
    <section className="mx-auto mt-24 max-w-[1360px] px-5 sm:px-8">
      <h2 className="mb-6 text-[40px] leading-none font-black tracking-[-0.03em]">
        Up next on the floor
      </h2>
      <div className="grid [grid-template-columns:repeat(auto-fit,minmax(260px,1fr))] gap-4">
        {event.sessions.map((s) => (
          <Link key={s.time + s.room} href={`/memos/${s.memo}`} className={card}>
            <span className="font-mono text-[13px]">
              {s.time} · {s.room}
            </span>
            <span className="font-serif text-2xl leading-tight">{title(s.memo)}</span>
          </Link>
        ))}
        <Link
          href="/memos/new"
          className={`${card} border-human bg-human text-ink hover:text-ink hover:brightness-95`}
        >
          <span className="font-mono text-[13px]">OPEN SLOT</span>
          <span className="text-[28px] leading-[1.05] font-black tracking-[-0.02em]">
            Propose a session →
          </span>
        </Link>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-line text-muted mx-auto mt-24 flex max-w-[1360px] flex-wrap justify-between gap-3 border-t px-5 pt-6 pb-10 font-mono text-[13px] sm:px-8">
      <a href="/llms.txt" className="no-underline">
        curl https://cooperate.bot/llms.txt
      </a>
      <a href={event.repoUrl} className="no-underline">
        fork this site for your own memo session
      </a>
    </footer>
  );
}
