"use client";

import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api } from "@/convex/_generated/api";
import { Avatar } from "./avatar";
import { BellIcon, CheckIcon } from "./icons";
import { when } from "./memo/comments";

type Inbox = NonNullable<FunctionReturnType<typeof api.notifications.inbox>>;
type Item = Inbox["items"][number];

const VERB: Record<string, string> = {
  mention: "mentioned you",
  reply: "replied to you",
  bot: "finished your request",
  new: "commented on your memo",
  active: "replied",
};

function useVisible() {
  return useSyncExternalStore(
    (cb) => {
      document.addEventListener("visibilitychange", cb);
      return () => document.removeEventListener("visibilitychange", cb);
    },
    () => document.visibilityState === "visible",
    () => false,
  );
}

// While this page shows a conversation, its notifications count as read.
export function useMarkSeen(match: ((item: Item) => boolean) | null) {
  const inbox = useQuery(api.notifications.inbox);
  const markRead = useMutation(api.notifications.markRead);
  const visible = useVisible();
  const targets = match
    ? (inbox?.items ?? []).filter((i) => i.count > 0 && match(i)).map((i) => i.targetId)
    : [];
  const key = targets.join(",");
  useEffect(() => {
    if (visible && key) void markRead({ targetIds: key.split(",") }).catch(() => {});
  }, [visible, key, markRead]);
}

// "(2) cooperate.bot" while there are unread pings. Next rewrites the title on navigation,
// so this watches it and puts the count back.
function useTitleCount(n: number) {
  useEffect(() => {
    const apply = () => {
      const bare = document.title.replace(/^\(\d+\) /, "");
      const next = n > 0 ? `(${n}) ${bare}` : bare;
      if (document.title !== next) document.title = next;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => {
      observer.disconnect();
      document.title = document.title.replace(/^\(\d+\) /, "");
    };
  }, [n]);
}

export function Bell() {
  const inbox = useQuery(api.notifications.inbox);
  const markRead = useMutation(api.notifications.markRead);
  const markAllRead = useMutation(api.notifications.markAllRead);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useTitleCount(inbox?.pings ?? 0);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!inbox) return null;
  const { items, pings, unread } = inbox;
  const label = pings ? `Notifications, ${pings} new` : "Notifications";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={label}
        title="Notifications"
        aria-expanded={open}
        className="border-line text-muted hover:border-ink hover:text-ink relative flex items-center rounded-lg border px-2 py-2 transition-colors sm:py-1.5"
      >
        <BellIcon size={16} />
        {pings > 0 ? (
          <span className="bg-human absolute -top-1.5 -right-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-white px-1 text-[10px] leading-none font-bold text-white tabular-nums">
            {pings > 9 ? "9+" : pings}
          </span>
        ) : (
          unread > 0 && (
            <span className="bg-human absolute -top-1 -right-1 h-3 w-3 rounded-full border-2 border-white" />
          )
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="border-line fixed inset-x-3 top-16 z-50 flex max-h-[min(560px,calc(100dvh-5rem))] flex-col rounded-xl border bg-white font-sans whitespace-normal shadow-[0_8px_30px_rgba(0,0,0,0.14)] sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-[380px]"
        >
          <div className="border-line flex items-center justify-between border-b py-2 pr-2 pl-4">
            <p className="text-[15px] font-semibold">Notifications</p>
            <button
              type="button"
              onClick={() => void markAllRead()}
              disabled={!unread}
              aria-label="Mark all read"
              title="Mark all read"
              className="text-muted hover:text-ink hover:bg-surface rounded-lg p-1.5 disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <CheckIcon size={16} />
            </button>
          </div>
          {items.length === 0 ? (
            <p className="text-muted px-4 py-8 text-center text-sm">Nothing yet.</p>
          ) : (
            <ul className="overflow-y-auto py-1">
              {items.map((item) => (
                <li key={item._id}>
                  <Row
                    item={item}
                    onOpen={() => {
                      setOpen(false);
                      if (item.count > 0) void markRead({ targetIds: [item.targetId] });
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function Row({ item, onOpen }: { item: Item; onOpen: () => void }) {
  const [first, ...rest] = item.actors;
  const fresh = item.count > 0;
  return (
    <Link
      href={item.href}
      onClick={onOpen}
      className={`hover:bg-surface-2 flex gap-3 px-4 py-2.5 text-[14px] leading-snug no-underline ${
        fresh ? "text-ink" : "text-muted"
      }`}
    >
      <Avatar name={first?.name ?? "?"} image={first?.image} size={28} />
      <div className="min-w-0 flex-1">
        <p>
          <span className={`font-semibold ${item.agentName ? "text-agent-text" : ""}`}>
            {first?.name}
            {item.agentName && `’s ${item.agentName}`}
          </span>
          {rest.length > 0 && (
            <span className="font-semibold">
              {" "}
              and {rest.length} {rest.length === 1 ? "other" : "others"}
            </span>
          )}{" "}
          {VERB[item.reason] ?? "replied"} in {item.where}
        </p>
        {item.quote && (
          <p className="text-muted border-human mt-1 line-clamp-1 border-l-2 pl-2 font-serif text-[13px]">
            {item.quote}
          </p>
        )}
        {item.snippet && <p className="mt-0.5 line-clamp-2 break-words">{item.snippet}</p>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5 pt-0.5">
        <span className="text-muted text-xs">{when(item.latestAt)}</span>
        {fresh && <span className="bg-human h-2 w-2 rounded-full" aria-label="Unread" />}
      </div>
    </Link>
  );
}
