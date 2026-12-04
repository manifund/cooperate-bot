"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

type Row = NonNullable<ReturnType<typeof useQuery<typeof api.memos.list>>>[number];

export const memoHref = (m: { home: boolean; slug: string }) =>
  m.home ? "/" : `/memos/${m.slug}`;

export const memoLabel = (
  m: { number?: number; title: string; home: boolean },
  markHome = false,
) =>
  m.number !== undefined
    ? `${String(m.number).padStart(2, "0")} · ${m.title}${markHome && m.home ? " (home)" : ""}`
    : m.title;

const label = "mb-2.5 font-mono text-xs tracking-[0.06em] text-muted uppercase";

// The memo tree. "home" is the homepage's ALL MEMOS list; "doc" splits out your drafts.
export function MemoSidebar({
  current,
  variant,
}: {
  current?: string;
  variant: "home" | "doc";
}) {
  const memos = useQuery(api.memos.list);
  const drafts = memos?.filter((m) => m.draft) ?? [];
  const published = memos?.filter((m) => !m.draft) ?? [];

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
          <span>{mirror ? `↳ mirror: ${m.title}` : memoLabel(m, variant === "doc")}</span>
          {m.draft && active && <span className="text-sm font-normal text-agent-text">editing</span>}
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
        className="mt-3 block rounded-lg border-[1.5px] border-dashed border-ink p-2.5 text-center font-medium no-underline"
      >
        + New memo
      </Link>
    </nav>
  );
}
