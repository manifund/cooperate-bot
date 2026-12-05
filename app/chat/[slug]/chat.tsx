"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Avatar } from "@/components/avatar";
import { BotCardById } from "@/components/bot-card";
import { HereNow } from "@/components/here-now";
import { Linkify } from "@/components/linkify";
import { Logo } from "@/components/logo";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import type { FunctionReturnType } from "convex/server";
import { usePresence, type PresenceRow } from "@/lib/presence";

type Message = NonNullable<FunctionReturnType<typeof api.chat.messages>>["messages"][number];
type Presence = ReturnType<typeof usePresence>;

const mentionsBot = (text: string) => /(^|[^\w@])@bot\b/i.test(text);

// The chat fills the screen under the top bar: channels on the left, the channel in the middle,
// and an open thread on the right. On phones each of those is its own screen.
export function Chat({ slug, threadId }: { slug: string; threadId?: string }) {
  const channels = useQuery(api.chat.channels);
  const data = useQuery(api.chat.messages, { slug });
  const me = useQuery(api.profiles.me);
  const threadHref = (id: string) => `/chat/${slug}/${id}`;
  const canPost = !!me?.canParticipate;
  const signedIn = !!me;
  // One room per channel, thread pane included; typing says which composer.
  const presence = usePresence(`chat:${slug}`);
  const rooms = useQuery(api.presence.rooms, { prefix: "chat:" });

  return (
    <main
      className={`chat-shell mx-auto grid min-h-0 w-full max-w-[1360px] flex-1 grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)] xl:border-x ${
        threadId ? "lg:grid-cols-[220px_minmax(0,1fr)_420px]" : ""
      } border-line`}
    >
      <aside className="border-line bg-surface-2 hidden min-h-0 flex-col overflow-y-auto border-r px-3 py-5 md:flex">
        <h2 className="text-muted px-2.5 text-sm font-medium">Channels</h2>
        <ul className="mt-2 space-y-0.5">
          {channels?.map((c) => (
            <li key={c._id}>
              <Link
                href={`/chat/${c.slug}`}
                aria-current={c.slug === slug ? "page" : undefined}
                className="hover:bg-surface hover:text-ink aria-[current=page]:bg-ink flex items-baseline gap-1.5 rounded-lg px-2.5 py-1.5 no-underline aria-[current=page]:text-white"
              >
                <span aria-hidden className="opacity-50">
                  #
                </span>
                {c.name}
                <ChannelFaces people={rooms?.[`chat:${c.slug}`] ?? []} />
              </Link>
            </li>
          ))}
        </ul>
        <Link
          href="/improvements"
          className="text-muted hover:bg-surface mt-auto flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm no-underline"
        >
          <Logo size={18} />
          What @bot has done
        </Link>
      </aside>

      <section className={`min-h-0 flex-col ${threadId ? "hidden lg:flex" : "flex"}`}>
        {data === null ? (
          <Empty>
            There’s no #{slug} channel.{" "}
            <Link href="/chat/general" className="underline">
              Go to #general
            </Link>
          </Empty>
        ) : (
          <>
            <header className="border-line border-b">
              <div className="hidden items-baseline gap-3 px-6 py-3.5 md:flex">
                <h1 className="shrink-0 text-lg font-semibold">
                  <span aria-hidden className="text-muted font-normal">
                    #{" "}
                  </span>
                  {data?.channel.name ?? slug}
                </h1>
                <p className="text-muted min-w-0 truncate text-sm">{data?.channel.description}</p>
                <div className="ml-auto shrink-0 self-center">
                  <HereNow crowd={presence.crowd} size={22} />
                </div>
              </div>
              <ChannelTabs channels={channels} slug={slug} />
            </header>
            <Scroller>
              {data && data.messages.length === 0 && (
                <Empty>Nothing in #{data.channel.name} yet. Start the conversation.</Empty>
              )}
              <MessageList
                messages={data?.messages ?? []}
                threadHref={threadHref}
                openThread={threadId}
                canPost={canPost}
              />
            </Scroller>
            {data && (
              <Composer
                key={data.channel._id}
                channelId={data.channel._id}
                placeholder={`Message #${data.channel.name}`}
                canPost={canPost}
                signedIn={signedIn}
                threadHref={threadHref}
                presence={presence}
              />
            )}
          </>
        )}
      </section>

      {threadId && data && (
        <Thread
          id={threadId}
          channel={data.channel}
          closeHref={`/chat/${slug}`}
          canPost={canPost}
          signedIn={signedIn}
          presence={presence}
        />
      )}
    </main>
  );
}

// Phones have no sidebar, so channels sit in a row under the channel name.
function ChannelTabs({ channels, slug }: { channels?: Doc<"channels">[]; slug: string }) {
  return (
    <nav
      aria-label="Channels"
      className="flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-4 pb-2.5 sm:px-6 md:hidden"
    >
      {channels?.map((c) => (
        <Link
          key={c._id}
          href={`/chat/${c.slug}`}
          aria-current={c.slug === slug ? "page" : undefined}
          className="border-line aria-[current=page]:bg-ink aria-[current=page]:border-ink shrink-0 rounded-full border px-3 py-1 text-sm no-underline aria-[current=page]:text-white"
        >
          #{c.name}
        </Link>
      ))}
      <Link
        href="/improvements"
        className="text-muted shrink-0 rounded-full px-2 py-1 text-sm no-underline"
      >
        @bot’s runs
      </Link>
    </nav>
  );
}

// A column-reverse scroller starts at the bottom and stays there as messages arrive,
// unless you've scrolled up to read.
function Scroller({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto overscroll-contain">
      <div className="px-2 pt-2 pb-4 sm:px-3">{children}</div>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-muted px-4 py-10 text-center sm:px-6">{children}</p>;
}

function MessageList({
  messages,
  threadHref,
  openThread,
  canPost,
}: {
  messages: Message[];
  threadHref?: (id: string) => string;
  openThread?: string;
  canPost?: boolean;
}) {
  return (
    <ol>
      {messages.map((m, i) => {
        const prev = messages[i - 1];
        const newDay =
          !prev || dayKey(prev._creationTime) !== dayKey(m._creationTime) ? m._creationTime : null;
        const grouped =
          !newDay &&
          prev &&
          !m.improvementId &&
          !prev.replyCount &&
          prev.authorId === m.authorId &&
          m._creationTime - prev._creationTime < 5 * 60_000;
        return (
          <li key={m._id}>
            {newDay !== null && <DayDivider time={newDay} />}
            <MessageRow
              m={m}
              grouped={!!grouped}
              open={openThread === m._id}
              threadHref={threadHref}
              canReply={canPost}
            />
          </li>
        );
      })}
    </ol>
  );
}

function MessageRow({
  m,
  grouped,
  open,
  threadHref,
  canReply,
}: {
  m: Message;
  grouped: boolean;
  open: boolean;
  threadHref?: (id: string) => string;
  canReply?: boolean;
}) {
  const bot = !!m.author?.bot;
  const name = m.author?.name ?? "Someone";
  return (
    <div
      className={`group relative grid grid-cols-[36px_minmax(0,1fr)] gap-x-3 rounded-xl px-2 sm:px-3 ${
        grouped ? "py-0.5" : "mt-2 pt-2 pb-1"
      } ${open ? "bg-agent-tint" : "hover:bg-surface-2"}`}
    >
      <div className="pt-0.5">
        {grouped ? (
          <time className="text-muted block pt-1 text-right text-[10px] opacity-0 group-hover:opacity-100">
            {clock(m._creationTime)}
          </time>
        ) : bot ? (
          <Logo size={36} />
        ) : (
          <Avatar name={name} image={m.author?.image} size={36} />
        )}
      </div>
      <div className="min-w-0">
        {!grouped && (
          <p className="flex items-baseline gap-2 leading-tight">
            <span className={`font-semibold ${bot ? "text-agent-text" : ""}`}>{name}</span>
            <time className="text-muted text-xs">{clock(m._creationTime)}</time>
            {threadHref && canReply && !m.replyCount && (
              <Link
                href={threadHref(m._id)}
                className="text-muted ml-auto hidden text-xs no-underline pointer-coarse:inline"
              >
                Reply
              </Link>
            )}
          </p>
        )}
        {m.improvementId ? (
          <BotCardById id={m.improvementId} />
        ) : (
          <p className="mt-0.5 max-w-[72ch] font-serif text-[1.0625rem] leading-[1.55] break-words whitespace-pre-wrap">
            <Linkify text={m.body} />
          </p>
        )}
        {threadHref && !!m.replyCount && (
          <Link
            href={threadHref(m._id)}
            className="text-agent-text border-agent-tint-2 hover:bg-agent-tint mt-1.5 mb-0.5 inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-sm font-medium no-underline"
          >
            <ThreadIcon />
            {m.replyCount} {m.replyCount === 1 ? "reply" : "replies"}
          </Link>
        )}
      </div>
      {threadHref && canReply && !m.replyCount && (
        <Link
          href={threadHref(m._id)}
          aria-label={`Reply to ${name} in a thread`}
          className="border-line text-muted hover:text-agent-text absolute top-1 right-2 flex items-center gap-1.5 rounded-lg border bg-white px-2 py-1 text-xs no-underline opacity-0 shadow-sm group-hover:opacity-100 focus:opacity-100 pointer-coarse:hidden"
        >
          <ThreadIcon />
          Reply
        </Link>
      )}
    </div>
  );
}

function DayDivider({ time }: { time: number }) {
  return (
    <div className="flex items-center gap-3 px-3 pt-5 pb-1" role="separator">
      <span className="bg-line h-px flex-1" />
      <span className="text-muted text-xs font-medium">{dayLabel(time)}</span>
      <span className="bg-line h-px flex-1" />
    </div>
  );
}

function Thread({
  id,
  channel,
  closeHref,
  canPost,
  signedIn,
  presence,
}: {
  id: string;
  channel: Doc<"channels">;
  closeHref: string;
  canPost: boolean;
  signedIn: boolean;
  presence: Presence;
}) {
  const data = useQuery(api.chat.thread, { id });
  const replies = data?.replies.length ?? 0;
  return (
    <section
      aria-label="Thread"
      className="border-line flex min-h-0 flex-col md:col-start-2 lg:col-start-auto lg:border-l"
    >
      <header className="border-line flex items-center gap-3 border-b px-4 py-3 sm:px-6 md:py-3.5">
        <Link
          href={closeHref}
          aria-label={`Back to #${channel.name}`}
          className="text-muted -ml-1 flex items-center gap-1 rounded-lg px-1 py-1 text-sm no-underline lg:hidden"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
            <path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.75" />
          </svg>
          #{channel.name}
        </Link>
        <h2 className="font-semibold lg:text-lg">Thread</h2>
        <span className="text-muted text-sm max-lg:hidden">in #{channel.name}</span>
        <Link
          href={closeHref}
          aria-label="Close thread"
          className="text-muted hover:bg-surface ml-auto hidden rounded-lg p-1.5 lg:block"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
            <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.75" />
          </svg>
        </Link>
      </header>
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
          key={data.root._id}
          channelId={channel._id}
          parentId={data.root._id}
          placeholder="Reply in thread"
          canPost={canPost}
          signedIn={signedIn}
          presence={presence}
        />
      )}
    </section>
  );
}

function Composer({
  channelId,
  parentId,
  placeholder,
  canPost,
  signedIn,
  threadHref,
  presence,
}: {
  channelId: Id<"channels">;
  parentId?: Id<"messages">;
  placeholder: string;
  canPost: boolean;
  signedIn: boolean;
  threadHref?: (id: string) => string;
  presence: Presence;
}) {
  const send = useMutation(api.chat.send);
  const router = useRouter();
  const box = useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);

  // "Typing" lasts while there's a draft and a keystroke in the last few seconds.
  const where = parentId ?? "channel";
  const { setTyping } = presence;
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  function typed(text: string) {
    if (idle.current) clearTimeout(idle.current);
    if (!text.trim()) return setTyping(undefined);
    setTyping(where);
    idle.current = setTimeout(() => setTyping(undefined), 4000);
  }
  useEffect(
    () => () => {
      if (idle.current) clearTimeout(idle.current);
      setTyping(undefined);
    },
    [setTyping],
  );
  const typing = <Typing rows={presence.others} where={where} />;

  if (!canPost)
    return (
      <div>
        {typing}
        <div className="border-line bg-surface-2 border-t px-4 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] text-[15px] sm:px-6">
          {signedIn ? (
            <p className="text-muted">You can post once an organizer accepts your RSVP.</p>
          ) : (
            <p className="text-muted">
              <Link href={`/sign-in?next=/chat`} className="text-ink font-medium underline">
                Sign in
              </Link>{" "}
              to chat. Accepted attendees can post; everyone can read.
            </p>
          )}
        </div>
      </div>
    );

  function resize() {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }

  async function submit() {
    const text = body.trim();
    if (!text) return;
    setBody("");
    typed("");
    setError(null);
    requestAnimationFrame(resize);
    try {
      const id = await send({ channelId, body: text, parentId });
      // The bot answers in the message's thread, so open it.
      if (id && threadHref && mentionsBot(text)) router.push(threadHref(id));
    } catch (e) {
      setBody(text);
      setError(e instanceof ConvexError ? String(e.data) : "Your message didn't send. Try again.");
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends on a keyboard; on phones the return key makes a new line and the button sends.
    const touch = window.matchMedia("(pointer: coarse)").matches;
    if (e.key === "Enter" && !e.shiftKey && !touch && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit();
    }
  }

  return (
    <div className="px-3 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
      {typing}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="border-line focus-within:border-agent flex items-end gap-2 rounded-2xl border bg-white py-1.5 pr-1.5 pl-4 shadow-[0_1px_2px_rgba(17,17,17,0.04)]"
      >
        <textarea
          ref={box}
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            typed(e.target.value);
            resize();
          }}
          onKeyDown={onKeyDown}
          rows={1}
          placeholder={placeholder}
          aria-label={placeholder}
          className="max-h-[200px] min-w-0 flex-1 resize-none bg-transparent py-1.5 text-base leading-6 focus:outline-none focus-visible:outline-none"
        />
        <button
          type="submit"
          disabled={!body.trim()}
          aria-label="Send"
          className="bg-ink hover:bg-agent disabled:bg-surface disabled:text-muted flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white transition-colors"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
            <path
              d="M8 13V3M3.5 7.5 8 3l4.5 4.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </form>
      {error ? (
        <p className="text-reject mt-1.5 px-1 text-sm">{error}</p>
      ) : (
        <p className="text-muted mt-1.5 hidden px-1 text-xs sm:block">
          Mention <span className="text-agent-text font-mono">@bot</span> to ask a question or
          request a change to this site. Shift+Enter for a new line.
        </p>
      )}
    </div>
  );
}

// "Austin is typing…" above a composer. Always takes its line, so the chat doesn't jump.
function Typing({ rows, where }: { rows: PresenceRow[]; where: string }) {
  const names = [
    ...new Set(rows.filter((r) => r.typing === where && r.name).map((r) => r.name!.split(" ")[0])),
  ];
  const text =
    names.length === 0
      ? ""
      : names.length === 1
        ? `${names[0]} is typing`
        : names.length === 2
          ? `${names[0]} and ${names[1]} are typing`
          : "Several people are typing";
  return (
    <p className="text-muted flex h-6 items-center gap-1.5 px-2 text-xs" aria-live="polite">
      {text && (
        <>
          <span className="typing-dots" aria-hidden>
            <span />
            <span />
            <span />
          </span>
          {text}…
        </>
      )}
    </p>
  );
}

// Who's in a channel right now, as small faces beside its name.
function ChannelFaces({ people }: { people: { who: string; name: string; image?: string }[] }) {
  if (!people.length) return null;
  return (
    <span
      className="ml-auto flex -space-x-1 self-center"
      title={`${people.map((p) => p.name).join(", ")} here now`}
    >
      {people.slice(0, 3).map((p) => (
        <Avatar key={p.who} name={p.name} image={p.image} size={14} />
      ))}
    </span>
  );
}

function ThreadIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden className="shrink-0">
      <path
        d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const dayKey = (t: number) => new Date(t).toDateString();

function dayLabel(t: number) {
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (dayKey(t) === today.toDateString()) return "Today";
  if (dayKey(t) === yesterday.toDateString()) return "Yesterday";
  return new Date(t).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
}

const clock = (t: number) =>
  new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
