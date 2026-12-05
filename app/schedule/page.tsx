"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { event } from "@/lib/event";

export default function Schedule() {
  const memos = useQuery(api.memos.list);
  const title = (slug: string) => memos?.find((m) => m.slug === slug)?.title ?? slug;
  return (
    <main className="mx-auto max-w-4xl px-5 py-12 sm:px-8">
      <h1 className="text-5xl font-black tracking-[-0.04em]">Schedule</h1>
      <p className="text-muted mt-3">
        {event.dateLong}, {event.time}, at {event.venue}. A draft: sessions get slots as memos come
        in.
      </p>
      <ol className="divide-line border-line mt-10 divide-y border-y">
        {event.schedule.map((s) => {
          const sessions = event.sessions.filter((x) => x.time === s.time);
          return (
            <li key={s.time} className="grid grid-cols-[4.5rem_1fr] gap-4 py-4">
              <span className="font-mono text-[15px]">{s.time}</span>
              <div>
                <p className="font-medium">{s.title}</p>
                {"note" in s && <p className="text-muted text-sm">{s.note}</p>}
                {sessions.length > 0 && (
                  <ul className="mt-2 flex flex-col gap-1">
                    {sessions.map((x) => (
                      <li key={x.room}>
                        <span className="text-muted font-mono text-[13px]">{x.room}</span>{" "}
                        <Link href={`/memos/${x.memo}`} className="font-serif text-lg">
                          {title(x.memo)}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <Link
        href="/memos/new"
        className="bg-human text-ink hover:text-ink mt-10 block rounded-2xl p-6 text-[28px] leading-tight font-black tracking-[-0.02em] no-underline"
      >
        Propose a session →
      </Link>
    </main>
  );
}
