"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { MemoView } from "@/components/memo/memo-view";
import { api } from "@/convex/_generated/api";

// The schedule is a memo too (page: "schedule"), edited by organizers like the homepage.
// Its live session block is components/memo/schedule-widget.tsx.
export default function Schedule() {
  const memo = useQuery(api.memos.page, { name: "schedule" });
  return (
    <main>
      {memo === undefined ? (
        <div className="min-h-[70vh]" />
      ) : memo === null ? (
        <p className="text-muted mx-auto max-w-2xl px-8 py-20">
          The schedule memo isn’t set up yet. Run <code>bunx convex run seed:all</code>.
        </p>
      ) : (
        <MemoView memo={memo} variant="home" />
      )}
      <div className="mx-auto max-w-[1360px] px-5 pb-16 sm:px-8">
        <Link
          href="/memos/new"
          className="bg-human text-ink hover:text-ink mt-16 block rounded-2xl p-6 text-[28px] leading-tight font-black tracking-[-0.02em] no-underline"
        >
          Propose a session →
        </Link>
      </div>
    </main>
  );
}
