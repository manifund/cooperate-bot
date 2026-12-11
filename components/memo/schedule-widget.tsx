"use client";

import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { api } from "@/convex/_generated/api";
import { useSeededQuery } from "@/lib/seeded-query";
import { event } from "@/lib/event";
import { displayTime, slotMemos, type ScheduleMemo, type Slot } from "@/lib/schedule";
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

// Each room keeps a soft color down its column. Neutral hues on purpose: blue and pink mean
// AI and human on this site.
const ROOM_STYLES = [
  { tint: "bg-[#f1f6ef]", dot: "bg-[#6f9a63]" },
  { tint: "bg-[#fbf5e8]", dot: "bg-[#c39a45]" },
  { tint: "bg-[#f4f1f8]", dot: "bg-[#8f7bb0]" },
];
// A session for everyone, across all rooms.
const WHOLE_STYLE = { tint: "bg-[#f3f1ec]", dot: "bg-[#8a8577]" };
const roomStyle = (i: number) => ROOM_STYLES[i % ROOM_STYLES.length];

export function SessionGrid() {
  const memos = useSeededQuery(api.memos.list);
  if (!memos) return <div className="bg-surface h-80 animate-pulse rounded-2xl" />;
  const { rows, waiting } = slotMemos(memos);
  // A time column, then one column per room (stacked on phones).
  const cols = "sm:[grid-template-columns:var(--schedule-cols)]";
  const colsVar = {
    "--schedule-cols": `3.5rem repeat(${event.rooms.length}, minmax(0, 1fr))`,
  } as CSSProperties;
  return (
    <div className="flex flex-col gap-6">
      <div
        style={colsVar}
        className="border-line overflow-hidden rounded-2xl border-[1.5px] bg-white p-2 sm:p-3"
      >
        <div className={`hidden gap-2 px-1 pt-1 pb-3 sm:grid ${cols}`}>
          <span />
          {event.rooms.map((room, i) => (
            <span
              key={room}
              className="text-muted flex items-center gap-2 font-mono text-[12px] tracking-[0.06em] uppercase"
            >
              <span className={`size-2 rounded-full ${roomStyle(i).dot}`} />
              {room}
            </span>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          {rows.map((r) => (
            <div key={r.time} className={`grid grid-cols-1 gap-2 ${cols}`}>
              <div className="flex items-baseline gap-2 px-1 pt-3 sm:flex-col sm:gap-0.5">
                <span className="font-mono text-[15px] font-medium">{displayTime(r.time)}</span>
                {!r.whole && (
                  <span className="text-muted font-mono text-[11px]">{event.sessionLength}</span>
                )}
              </div>
              {r.slots.map((s, i) =>
                s.memo ? (
                  <SessionCard key={s.room} slot={s} index={i} whole={r.whole} />
                ) : (
                  <Link
                    key={s.room}
                    href="/memos/new"
                    className="border-line hover:border-ink group flex min-h-[92px] flex-col items-start justify-between gap-3 rounded-xl border-[1.5px] border-dashed p-3.5 text-[14px] font-medium transition"
                  >
                    <span className="text-muted group-hover:text-ink">+ Propose a session</span>
                    <span className="text-muted font-mono text-[11px] font-normal sm:hidden">
                      {s.room}
                    </span>
                  </Link>
                ),
              )}
            </div>
          ))}
        </div>
      </div>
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

// A filled slot. The whole card opens the memo; a remote session's Meet link sits on top.
function SessionCard({
  slot: s,
  index: i,
  whole,
}: {
  slot: Slot<ScheduleMemo>;
  index: number;
  whole?: boolean;
}) {
  return (
    <div
      className={`group relative flex min-h-[92px] flex-col justify-between gap-3 rounded-xl p-3.5 transition hover:-translate-y-px hover:shadow-[0_2px_10px_rgba(0,0,0,0.06)] ${whole ? `${WHOLE_STYLE.tint} sm:[grid-column:2/-1]` : roomStyle(i).tint}`}
    >
      <div className="flex flex-col gap-1">
        <Link
          href={`/memos/${s.memo!.slug}`}
          className="font-serif text-[16px] leading-snug no-underline after:absolute after:inset-0 after:rounded-xl"
        >
          <span className="group-hover:underline">{s.memo!.title}</span>
        </Link>
        {s.leaders.length > 0 && (
          <span className="text-muted text-[13px] leading-snug">{s.leaders.join(", ")}</span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {s.remote && (
          <a
            href={s.remote}
            target="_blank"
            rel="noopener noreferrer"
            title="Join on Google Meet"
            className="text-ink border-ink/15 relative z-10 inline-flex items-center gap-1.5 rounded-full border bg-white/70 py-0.5 pr-2.5 pl-2 font-mono text-[11px] leading-5 tracking-[0.04em] whitespace-nowrap uppercase no-underline transition hover:bg-white"
          >
            <VideoIcon />
            Remote · Join
          </a>
        )}
        <span className="text-muted flex items-center gap-1.5 font-mono text-[11px] sm:hidden">
          <span className={`size-1.5 rounded-full ${whole ? WHOLE_STYLE.dot : roomStyle(i).dot}`} />
          {s.room}
        </span>
      </div>
    </div>
  );
}

export function VideoIcon({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="2.5" y="6" width="13" height="12" rx="2.5" />
      <path d="m15.5 10.5 5-3v9l-5-3" />
    </svg>
  );
}
