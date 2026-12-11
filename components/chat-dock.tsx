"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "convex/react";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  Composer,
  Empty,
  MentionsContext,
  MessageList,
  MessageRow,
  OpenThreadContext,
  Scroller,
  useMentionData,
} from "@/app/chat/[slug]/chat";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import { usePresence } from "@/lib/presence";
import { useMarkSeen } from "@/components/notifications";

// The bubble opens #site, where questions, bugs and requests for the site go, until you pick
// another channel; the pick and when you last read each channel are kept in localStorage.
const DEFAULT = "site";
const CHANNEL_KEY = "chat-dock-channel";
const seenKey = (slug: string) => `chat-dock-seen:${slug}`;
const CHANGED = "chat-dock-change";
export const OPEN_CHAT_DOCK = "chat-dock-open";

function store(key: string, value: string) {
  localStorage.setItem(key, value);
  window.dispatchEvent(new Event(CHANGED));
}
function onStore(changed: () => void) {
  window.addEventListener(CHANGED, changed);
  window.addEventListener("storage", changed);
  return () => {
    window.removeEventListener(CHANGED, changed);
    window.removeEventListener("storage", changed);
  };
}

// A round button in the bottom right of every page (except chat itself) that opens a channel in
// a panel, so a question, bug or idea can be sent without leaving the page you're on.
export function ChatDock() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const slug = useSyncExternalStore(
    onStore,
    () => localStorage.getItem(CHANNEL_KEY) ?? DEFAULT,
    () => DEFAULT,
  );
  const data = useQuery(api.chat.messages, { slug });
  const latest = data?.messages.at(-1)?._creationTime ?? 0;
  const seen = useSyncExternalStore(
    onStore,
    () => Number(localStorage.getItem(seenKey(slug)) ?? 0),
    () => null,
  );
  useEffect(() => {
    if (open && latest) store(seenKey(slug), String(latest));
  }, [open, latest, slug]);
  // The ⌘K palette's "Open chat" (components/command-palette.tsx).
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_CHAT_DOCK, show);
    return () => window.removeEventListener(OPEN_CHAT_DOCK, show);
  }, []);
  // A remembered channel that's since been removed falls back to #site.
  useEffect(() => {
    if (data === null && slug !== DEFAULT) store(CHANNEL_KEY, DEFAULT);
  }, [data, slug]);

  if (pathname.startsWith("/chat") || data === null) return null;
  const unread = seen !== null && latest > seen;

  return (
    <>
      {open && data && (
        <Panel
          channel={data.channel}
          pick={(next) => store(CHANNEL_KEY, next)}
          close={() => setOpen(false)}
        />
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={open ? "Close chat" : `Open #${slug} chat`}
        title={open ? "Close chat" : `Ask a question or report a bug in #${slug}`}
        className={`bg-ink fixed right-4 bottom-4 z-40 h-14 w-14 items-center justify-center rounded-full text-white shadow-[0_6px_20px_rgba(17,17,17,0.25)] transition-transform hover:scale-105 sm:right-6 sm:bottom-6 ${
          open ? "hidden sm:flex" : "flex"
        }`}
      >
        {open ? (
          <svg width="20" height="20" viewBox="0 0 16 16" aria-hidden>
            <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.75" />
          </svg>
        ) : (
          <BubbleIcon />
        )}
        {unread && !open && (
          <span className="bg-human absolute top-0.5 right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white" />
        )}
      </button>
    </>
  );
}

function Panel({
  channel,
  pick,
  close,
}: {
  channel: Doc<"channels">;
  pick: (slug: string) => void;
  close: () => void;
}) {
  const slug = channel.slug;
  const [picking, setPicking] = useState(false);
  const pathname = usePathname();
  const channels = useQuery(api.chat.channels);
  const data = useQuery(api.chat.messages, { slug: slug });
  const me = useQuery(api.profiles.me);
  const mentionData = useMentionData(channels, me ?? undefined);
  const presence = usePresence(`chat:${slug}`);
  const [thread, setThread] = useState<string | null>(null);
  const canPost = !!me?.canParticipate;
  const threadHref = (id: string) => `/chat/${slug}/${id}`;
  const fromUrl = pathname === "/" ? undefined : `${window.location.origin}${pathname}`;

  // Escape backs out of a thread, then closes the panel, unless something else used it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (picking) setPicking(false);
      else if (thread) setThread(null);
      else close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picking, thread, close]);

  return (
    <MentionsContext.Provider value={mentionData}>
      <OpenThreadContext.Provider value={setThread}>
        <section
          aria-label={`#${channel.name} chat`}
          className="border-line fixed inset-0 z-50 flex flex-col bg-white sm:inset-auto sm:right-6 sm:bottom-24 sm:h-[min(640px,calc(100dvh-8rem))] sm:w-[420px] sm:rounded-2xl sm:border sm:shadow-[0_12px_40px_rgba(17,17,17,0.18)]"
        >
          <header className="border-line flex items-center gap-2 border-b py-2.5 pr-2 pl-4">
            {thread ? (
              <button
                type="button"
                onClick={() => setThread(null)}
                className="text-muted hover:text-ink -ml-1 flex items-center gap-1 rounded-lg px-1 py-1 text-sm"
              >
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                  <path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.75" />
                </svg>
                #{channel.name}
              </button>
            ) : (
              <div className="relative min-w-0">
                <button
                  type="button"
                  onClick={() => setPicking((p) => !p)}
                  aria-expanded={picking}
                  aria-haspopup="listbox"
                  title="Switch channel"
                  className="hover:bg-surface -ml-1.5 flex min-w-0 items-center gap-1 rounded-lg px-1.5 py-1 font-semibold"
                >
                  <span aria-hidden className="text-muted font-normal">
                    #
                  </span>
                  <span className="truncate">{channel.name}</span>
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 16 16"
                    aria-hidden
                    className="text-muted"
                  >
                    <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.75" />
                  </svg>
                </button>
                {picking && (
                  <button
                    type="button"
                    aria-label="Close channel list"
                    tabIndex={-1}
                    onClick={() => setPicking(false)}
                    className="fixed inset-0 z-10 cursor-default"
                  />
                )}
                {picking && (
                  <ul
                    role="listbox"
                    aria-label="Channels"
                    className="border-line absolute top-full left-0 z-20 mt-1 max-h-80 w-64 overflow-y-auto rounded-xl border bg-white py-1 shadow-[0_4px_16px_rgba(17,17,17,0.08)]"
                  >
                    {channels?.map((c) => (
                      <li key={c._id} role="option" aria-selected={c._id === channel._id}>
                        <button
                          type="button"
                          onClick={() => {
                            pick(c.slug);
                            setThread(null);
                            setPicking(false);
                          }}
                          className="hover:bg-agent-tint flex w-full items-baseline gap-1.5 px-3 py-1.5 text-left"
                        >
                          <span aria-hidden className="text-muted">
                            #
                          </span>
                          <span className={c._id === channel._id ? "font-semibold" : ""}>
                            {c.name}
                          </span>
                          {c.description && (
                            <span className="text-muted min-w-0 truncate text-sm">
                              {c.description}
                            </span>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <Link
              href={thread ? threadHref(thread) : `/chat/${slug}`}
              onClick={close}
              title="Open in full chat"
              aria-label="Open in full chat"
              className="text-muted hover:text-ink hover:bg-surface ml-auto rounded-lg p-1.5"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                <path
                  d="M9 3h4v4M13 3 7.5 8.5M11.5 9.5V13H3V4.5h3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
              </svg>
            </Link>
            <button
              type="button"
              onClick={close}
              aria-label="Close chat"
              className="text-muted hover:text-ink hover:bg-surface rounded-lg p-1.5"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.75" />
              </svg>
            </button>
          </header>
          {thread ? (
            <DockThread
              key={thread}
              id={thread}
              channel={channel}
              canPost={canPost}
              signedIn={!!me}
              presence={presence}
            />
          ) : (
            <>
              <Scroller>
                {data?.messages.length === 0 && (
                  <Empty>
                    {slug === "site"
                      ? "Ask a question, report a bug, or ask @bot to change the site."
                      : `Nothing in #${channel.name} yet.`}
                  </Empty>
                )}
                <MessageList
                  messages={data?.messages ?? []}
                  threadHref={threadHref}
                  canPost={canPost}
                />
              </Scroller>
              <Composer
                key={channel._id}
                channelId={channel._id}
                placeholder={`Message #${channel.name}`}
                canPost={canPost}
                signedIn={!!me}
                threadHref={threadHref}
                presence={presence}
                fromUrl={fromUrl}
              />
            </>
          )}
        </section>
      </OpenThreadContext.Provider>
    </MentionsContext.Provider>
  );
}

function DockThread({
  id,
  channel,
  canPost,
  signedIn,
  presence,
}: {
  id: string;
  channel: Doc<"channels">;
  canPost: boolean;
  signedIn: boolean;
  presence: ReturnType<typeof usePresence>;
}) {
  const data = useQuery(api.chat.thread, { id });
  const replies = data?.replies.length ?? 0;
  useMarkSeen((n) => n.targetId === id);
  return (
    <>
      <Scroller>
        {data === null && <Empty>This thread was deleted.</Empty>}
        {data && (
          <>
            <MessageRow m={data.root} grouped={false} open={false} />
            <div className="flex items-center gap-3 px-3 pt-3 pb-1" role="separator">
              <span className="text-muted text-xs font-medium">
                {replies === 0
                  ? "No replies yet"
                  : `${replies} ${replies === 1 ? "reply" : "replies"}`}
              </span>
              <span className="bg-line h-px flex-1" />
            </div>
            <MessageList messages={data.replies} />
          </>
        )}
      </Scroller>
      {data && (
        <Composer
          channelId={channel._id}
          parentId={data.root._id}
          placeholder="Reply in thread"
          canPost={canPost}
          signedIn={signedIn}
          presence={presence}
        />
      )}
    </>
  );
}

function BubbleIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
      <path
        d="M4 11.5C4 7.4 7.6 4.5 12 4.5s8 2.9 8 7-3.6 7-8 7c-.9 0-1.8-.1-2.6-.4L5 19.5l1.1-3.4C4.8 14.9 4 13.3 4 11.5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
    </svg>
  );
}
