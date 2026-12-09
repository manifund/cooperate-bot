"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Avatar } from "@/components/avatar";
import {
  CommentIcon,
  DocIcon,
  HomeIcon,
  MirrorIcon,
  PersonPlusIcon,
  PlusIcon,
  StubIcon,
  WordsIcon,
} from "@/components/icons";
import { memoHref, memoLabel } from "@/components/memo/memo-sidebar";
import { authorsOf } from "@/components/memo/authors";
import { api } from "@/convex/_generated/api";

type Memo = FunctionReturnType<typeof api.memos.list>[number];

// Seeded stubs and mirrors open with the same boilerplate; skip it in previews.
const excerptOf = (text: string) =>
  text
    .replace(/^Stub\.\s*(Claim this memo by editing it\.)?\s*/, "")
    .replace(/^Summary for discussion\.\s*(Read the full post at the link above[^.]*\.)?\s*/, "");

const kindOf = (m: Memo) =>
  m.home
    ? "home"
    : m.page
      ? "page"
      : m.number === undefined && m.sourceUrl
        ? "mirror"
        : authorsOf(m).length
          ? "memo"
          : "stub";

const ICONS = {
  home: HomeIcon,
  page: HomeIcon,
  mirror: MirrorIcon,
  memo: DocIcon,
  stub: StubIcon,
};

export default function Memos() {
  const memos = useQuery(api.memos.list);
  const me = useQuery(api.profiles.me);
  return (
    <main className="mx-auto max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
      <header className="flex items-center gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-4xl font-black tracking-[-0.04em] sm:text-5xl">Memos</h1>
          {memos && <span className="text-muted font-mono text-base">{memos.length}</span>}
        </div>
        {me?.canParticipate && (
          <Link
            href="/memos/new"
            className="bg-ink ml-auto flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold text-white no-underline hover:text-white hover:opacity-85"
          >
            <PlusIcon size={15} />
            New memo
          </Link>
        )}
      </header>

      <ul className="mt-10 flex flex-col">
        {memos?.map((m) => (
          <Row key={m._id} m={m} />
        ))}
      </ul>
    </main>
  );
}

function Row({ m }: { m: Memo }) {
  const kind = kindOf(m);
  const Glyph = ICONS[kind];
  const excerpt = m.excerpt && excerptOf(m.excerpt);
  return (
    <li className="border-line border-t first:border-t-0">
      <Link
        href={memoHref(m)}
        className="group hover:bg-surface-2 -mx-3 flex gap-4 rounded-xl px-3 py-5 no-underline hover:text-inherit"
      >
        <span
          className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg ${
            kind === "home" || kind === "page"
              ? "bg-ink text-white"
              : "bg-surface text-muted group-hover:text-ink"
          }`}
        >
          <Glyph size={18} />
        </span>

        <div className="min-w-0 flex-1">
          <h2 className="flex flex-wrap items-baseline gap-x-2 text-lg leading-snug font-bold tracking-[-0.01em]">
            <span className="group-hover:text-agent">{memoLabel(m)}</span>
            {kind === "mirror" && (
              <span className="text-muted font-mono text-xs font-normal tracking-wide">
                (mirror)
              </span>
            )}
            {m.draft && (
              <span className="bg-agent-tint text-agent-text rounded px-1.5 py-0.5 font-mono text-[11px] font-normal tracking-wide uppercase">
                draft
              </span>
            )}
          </h2>

          {excerpt && (
            <p className="text-muted mt-1.5 line-clamp-2 font-serif text-[0.95rem] leading-relaxed">
              {excerpt}
            </p>
          )}

          <p className="text-muted mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
            <Byline m={m} kind={kind} />
            <span className="flex items-center gap-1.5">
              <WordsIcon size={14} />
              {m.words} words
            </span>
            <span
              className="flex items-center gap-1.5"
              title={m.commentCount === 1 ? "1 comment" : `${m.commentCount} comments`}
            >
              <CommentIcon size={14} />
              {m.commentCount}
            </span>
          </p>
        </div>
      </Link>
    </li>
  );
}

function Byline({ m, kind }: { m: Memo; kind: ReturnType<typeof kindOf> }) {
  if (m.sourceAuthor) return <span>Summary of {m.sourceAuthor}’s post</span>;
  if (kind === "memo")
    return (
      <span className="text-ink flex flex-wrap items-center gap-1.5">
        {authorsOf(m).map((a, i) => (
          <span key={a._id} className="flex items-center gap-1.5">
            <Avatar name={a.name} image={a.image} size={16} />
            {a.name}
            {i < authorsOf(m).length - 1 ? "," : ""}
          </span>
        ))}
      </span>
    );
  if (kind === "home") return <span>The homepage</span>;
  if (kind === "page") return <span>The /{m.page} page</span>;
  return (
    <span className="flex items-center gap-1.5">
      <span className="text-human">
        <PersonPlusIcon size={14} />
      </span>
      Open for an author
    </span>
  );
}
