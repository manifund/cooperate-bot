"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useSeededQuery } from "@/lib/seeded-query";
import { memoPath } from "@/lib/memo-path";
import { displayTime, slotMemos } from "@/lib/schedule";

type Row = NonNullable<ReturnType<typeof useQuery<typeof api.memos.list>>>[number];

export const memoHref = (m: { home: boolean; page?: string; slug: string; _id: string }) =>
  memoPath(m);

// Numbers only order the sidebar; they aren't shown.
export const memoLabel = (m: { title: string; home: boolean }, markHome = false) =>
  `${m.title}${markHome && m.home ? " (home)" : ""}`;

const label = "mb-2.5 font-mono text-xs tracking-[0.06em] text-muted uppercase";

// The memo tree. "home" is the homepage's ALL MEMOS list; "doc" splits out your drafts.
export function MemoSidebar({ current, variant }: { current?: string; variant: "home" | "doc" }) {
  const memos = useSeededQuery(api.memos.list);
  const drafts = memos?.filter((m) => m.draft) ?? [];
  // Site pages first, then sessions in schedule order (time, then room), then the rest.
  const slots = memos ? slotMemos(memos).rows.flatMap((r) => r.slots) : [];
  const slotIndex = new Map(slots.flatMap((s, i) => (s.memo ? [[s.memo.slug, i] as const] : [])));
  const timeOf = new Map(slots.flatMap((s) => (s.memo ? [[s.memo.slug, s.time] as const] : [])));
  const order = (m: Row) =>
    m.home || m.page ? -1 : (slotIndex.get(m.slug) ?? Number.MAX_SAFE_INTEGER);
  const published = (memos?.filter((m) => !m.draft) ?? []).sort((a, b) => order(a) - order(b));

  const item = (m: Row) => {
    const active = m.slug === current;
    const mirror = m.number === undefined && !!m.sourceUrl;
    return (
      <li key={m._id}>
        <Link
          href={memoHref(m)}
          aria-current={active ? "page" : undefined}
          className={`flex items-baseline justify-between gap-2 rounded-lg px-2.5 py-2 no-underline ${
            active ? "bg-surface font-bold" : ""
          } ${mirror ? "text-muted" : ""}`}
        >
          <span>
            {memoLabel(m, variant === "doc")}
            {mirror && <span className="ml-1.5 font-mono text-xs">(mirror)</span>}
          </span>
          {timeOf.has(m.slug) && (
            <span className="text-muted shrink-0 font-mono text-xs font-normal">
              {displayTime(timeOf.get(m.slug)!)}
            </span>
          )}
          {m.draft && active && (
            <span className="text-agent-text text-sm font-normal">editing</span>
          )}
        </Link>
      </li>
    );
  };

  return (
    <nav aria-label="Memos" className="text-[15px] leading-snug">
      {variant === "doc" && drafts.length > 0 && (
        <>
          <p className={label}>Your drafts</p>
          <ul className="mb-6 flex flex-col gap-0.5">{drafts.map(item)}</ul>
        </>
      )}
      <p className={label}>{variant === "home" ? "All memos" : "Published"}</p>
      <ul className="flex flex-col gap-0.5">{published.map(item)}</ul>
      <Link
        href="/memos/new"
        className="border-ink mt-3 block rounded-lg border-[1.5px] border-dashed p-2.5 text-center font-medium no-underline"
      >
        + New memo
      </Link>
    </nav>
  );
}
