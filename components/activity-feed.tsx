"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { useContext, useEffect, useState } from "react";
import type { FunctionReturnType } from "convex/server";
import { Avatar } from "@/components/avatar";
import { ChatText } from "@/components/chat-text";
import { DocIcon } from "@/components/icons";
import { Logo } from "@/components/logo";
import {
  DayDivider,
  Empty,
  MentionsContext,
  Scroller,
  clock,
  dayKey,
} from "@/app/chat/[slug]/chat";
import { api } from "@/convex/_generated/api";

type Item = FunctionReturnType<typeof api.activity.feed>[number];

const SEEN_KEY = "activity-seen";

// #activity: memo comment discussions from across the site, one per row, latest at the
// bottom like any channel. Read-only; replies happen on the memo.
export function ActivityFeed() {
  const items = useQuery(api.activity.feed);
  // Where you'd read up to on your last visit, fixed for this one so the line stays put.
  // (The feed only loads in the browser, so nothing here renders on the server.)
  const [seenAt] = useState(() =>
    typeof window === "undefined" ? 0 : Number(localStorage.getItem(SEEN_KEY) ?? 0),
  );
  const latest = items?.at(-1)?.latestAt ?? 0;
  useEffect(() => {
    if (latest) localStorage.setItem(SEEN_KEY, String(latest));
  }, [latest]);
  const firstNew = seenAt ? items?.find((i) => i.latestAt > seenAt)?.id : undefined;

  return (
    <Scroller>
      {items?.length === 0 && <Empty>No memo comments yet.</Empty>}
      <ol>
        {items?.map((item, i) => {
          const prev = items[i - 1];
          const newDay = !prev || dayKey(prev.latestAt) !== dayKey(item.latestAt);
          return (
            <li key={item.id}>
              {newDay && <DayDivider time={item.latestAt} />}
              {item.id === firstNew && <NewLine />}
              <Conversation item={item} />
            </li>
          );
        })}
      </ol>
    </Scroller>
  );
}

function NewLine() {
  return (
    <div className="flex items-center gap-3 px-3 pt-3" role="separator">
      <span className="bg-human h-px flex-1" />
      <span className="text-human text-xs font-medium">New</span>
    </div>
  );
}

function Conversation({ item }: { item: Item }) {
  const { pattern, myName } = useContext(MentionsContext);
  const rootAgent = !!item.comments[0]?.author?.bot || !!item.comments[0]?.agentName;
  return (
    <article
      className={`hover:bg-surface-2 mt-2 rounded-xl px-2 pt-2 pb-1.5 sm:px-3 ${item.resolved ? "opacity-60" : ""}`}
    >
      <div className="flex gap-2 leading-tight">
        <span className="text-muted">
          <DocIcon size={18} />
        </span>
        <p className="min-w-0">
          <Link href={item.memo.href} className="mr-2 font-semibold no-underline">
            {item.memo.title}
          </Link>
          <time className="text-muted text-xs whitespace-nowrap">{clock(item.latestAt)}</time>
          {item.resolved && <span className="text-muted ml-2 text-xs">Resolved</span>}
        </p>
      </div>
      <div className="border-line mt-1.5 ml-[8px] border-l pl-[18px]">
        {item.quote && (
          <Link
            href={item.href}
            className={`text-muted mb-2 line-clamp-2 border-l-[3px] pl-2.5 font-serif text-[13px] no-underline ${
              rootAgent ? "border-agent" : "border-human"
            }`}
          >
            {item.quote}
          </Link>
        )}
        {item.earlier > 0 && (
          <Link href={item.href} className="text-muted mb-1.5 block text-xs no-underline">
            {item.earlier} earlier {item.earlier === 1 ? "comment" : "comments"}
          </Link>
        )}
        <ol className="space-y-2">
          {item.comments.map((c) => {
            const agent = !!c.author?.bot || !!c.agentName;
            const name = `${c.author?.name ?? "Someone"}${c.agentName ? `’s ${c.agentName}` : ""}`;
            return (
              <li key={c._id} className="grid grid-cols-[22px_minmax(0,1fr)] gap-x-2.5">
                <div className="pt-0.5">
                  {c.author?.bot ? (
                    <Logo size={22} />
                  ) : (
                    <Avatar name={c.author?.name ?? "Someone"} image={c.author?.image} size={22} />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="flex items-baseline gap-2 text-sm leading-tight">
                    <span
                      className={`font-semibold ${agent ? "text-agent-text" : ""} ${c.author?.bot ? "font-bot" : ""}`}
                    >
                      {name}
                    </span>
                    <time className="text-muted text-xs">{clock(c._creationTime)}</time>
                  </p>
                  <div className="chat-prose mt-0.5 max-w-[72ch] font-serif text-[13.5px] leading-[1.55] break-words">
                    <ChatText text={c.body} pattern={pattern} myName={myName} />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </article>
  );
}
