"use client";

import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { slotMemos } from "@/lib/schedule";
import { ScheduleNode } from "./schedule-node";

// The Schedule memo's live block: session slots, filled as memos are published.
export const ScheduleWidget = ScheduleNode.extend({
  addNodeView() {
    return ReactNodeViewRenderer(ScheduleView);
  },
});

function ScheduleView({ selected }: NodeViewProps) {
  return (
    <NodeViewWrapper
      contentEditable={false}
      data-drag-handle
      className={`schedule-view my-6 rounded-2xl font-sans ${selected ? "ring-agent ring-2 ring-offset-4" : ""}`}
    >
      <SessionGrid />
    </NodeViewWrapper>
  );
}

export function SessionGrid() {
  const memos = useQuery(api.memos.list);
  if (!memos) return <div className="bg-surface h-64 animate-pulse rounded-2xl" />;
  const { rounds, waiting } = slotMemos(memos);
  return (
    <div className="flex flex-col gap-6">
      {rounds.map((r) => (
        <section key={r.name}>
          <p className="text-muted mb-2 font-mono text-xs tracking-[0.06em] uppercase">{r.name}</p>
          <ol className="border-line divide-line divide-y overflow-hidden rounded-2xl border-[1.5px]">
            {r.slots.map((s) => (
              <li
                key={s.time + s.room}
                className={`grid grid-cols-[3.25rem_4.5rem_1fr] items-baseline gap-3 px-4 py-3 ${
                  s.memo ? "" : "bg-human-tint"
                }`}
              >
                <span className="font-mono text-[14px]">{s.time}</span>
                <span className="text-muted font-mono text-[13px]">{s.room}</span>
                {s.memo ? (
                  <Link
                    href={`/memos/${s.memo.slug}`}
                    className="font-serif text-[17px] leading-snug hover:underline"
                  >
                    {s.memo.title}
                  </Link>
                ) : (
                  <Link
                    href="/memos/new"
                    className="text-muted hover:text-ink text-[15px] font-medium"
                  >
                    Open slot: propose a session →
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </section>
      ))}
      {waiting.length > 0 && (
        <section>
          <p className="text-muted mb-2 font-mono text-xs tracking-[0.06em] uppercase">
            Waiting for a slot
          </p>
          <ul className="flex flex-col gap-1">
            {waiting.map((m) => (
              <li key={m._id}>
                <Link href={`/memos/${m.slug}`} className="font-serif text-[17px] hover:underline">
                  {m.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
