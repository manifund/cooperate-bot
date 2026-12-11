"use client";

import Link from "next/link";
import { MemoView } from "@/components/memo/memo-view";
import { api } from "@/convex/_generated/api";
import { event } from "@/lib/event";
import { useSeededQuery } from "@/lib/seeded-query";
import { displayTime, slotMemos } from "@/lib/schedule";

// The homepage is Memo 00: the same reader, comments and reacts as any memo.
export function Home() {
  const memo = useSeededQuery(api.memos.home);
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
  const memos = useSeededQuery(api.memos.list);
  // The first sessions on the schedule, filled in the same way as /schedule.
  const next = memos
    ? slotMemos(memos)
        .rows.flatMap((r) => r.slots)
        .filter((s) => s.memo)
        .slice(0, 3)
    : [];
  const card =
    "flex min-h-[180px] flex-col gap-8 rounded-2xl border-[1.5px] border-ink p-[22px] no-underline";
  return (
    <section className="mx-auto mt-24 max-w-[1360px] px-5 sm:px-8">
      <h2 className="mb-6 text-[40px] leading-none font-black tracking-[-0.03em]">
        Up next on the floor
      </h2>
      <div className="grid [grid-template-columns:repeat(auto-fit,minmax(260px,1fr))] gap-4">
        {next.map((s) => (
          <Link key={s.time + s.room} href={`/memos/${s.memo!.slug}`} className={card}>
            <span className="font-mono text-[13px]">
              {displayTime(s.time)} · {s.room}
              {s.remote ? " · Remote" : ""}
            </span>
            <span className="flex flex-col gap-1.5">
              <span className="font-serif text-2xl leading-tight">{s.memo!.title}</span>
              {s.leaders.length > 0 && (
                <span className="text-muted text-[15px]">{s.leaders.join(", ")}</span>
              )}
            </span>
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
