"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { Avatar } from "@/components/avatar";
import { BotCardById } from "@/components/bot-card";
import { HereNow } from "@/components/here-now";
import {
  ChatEditor,
  draftContent,
  insertMention,
  newLine,
  textBeforeCaret,
  toggleLink,
  toMessageText,
  type Editor,
} from "@/components/chat-editor";
import { ChatText, mentionPattern, mentions } from "@/components/chat-text";
import { Logo } from "@/components/logo";
import { EmojiPicker, ReactionChips, SmileyPlus } from "@/components/reactions";
import { api } from "@/convex/_generated/api";
import { imageFiles, uploadError, useUploadImage, type Uploaded } from "@/lib/upload-image";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import type { FunctionReturnType } from "convex/server";
import { usePresence, type PresenceRow } from "@/lib/presence";

type Message = NonNullable<FunctionReturnType<typeof api.chat.messages>>["messages"][number];
type Presence = ReturnType<typeof usePresence>;

const mentionsBot = (text: string) => /(^|[^\w@])@bot\b/i.test(text);

// Who and what can be @- or #-mentioned, and who's reading, for the composer and message rows.
type Suggestion = { key: string; label: string; insert: string; hint?: string; image?: string };
type Mentions = {
  people: Suggestion[];
  channels: Suggestion[];
  pattern: RegExp | null;
  myId?: Id<"profiles">;
  myName?: string;
  canReact?: boolean;
};
export const MentionsContext = createContext<Mentions>({
  people: [],
  channels: [],
  pattern: null,
});

// Where thread links go. The full chat navigates to /chat/<channel>/<id>; the floating chat
// opens threads in place instead, so it passes a function here.
export const OpenThreadContext = createContext<((id: string) => void) | null>(null);
function useThreadClick(id: string) {
  const open = useContext(OpenThreadContext);
  return (e: ReactMouseEvent) => {
    if (!open || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    open(id);
  };
}

export function useMentionData(
  channels?: Doc<"channels">[],
  me?: { profile?: Doc<"profiles"> | null; canParticipate?: boolean } | null,
) {
  const attendees = useQuery(api.profiles.attendees);
  return useMemo<Mentions>(() => {
    const people: Suggestion[] = [
      { key: "bot", label: "bot", insert: "bot", hint: "asks the site’s bot" },
      ...(attendees ?? []).map((p) => ({
        key: p._id,
        label: p.name,
        insert: p.name,
        hint: p.affiliation,
        image: p.image ?? undefined,
      })),
    ];
    const rooms: Suggestion[] = (channels ?? []).map((c) => ({
      key: c._id,
      label: c.name,
      insert: c.slug,
      hint: c.description,
    }));
    return {
      people,
      channels: rooms,
      pattern: mentionPattern(
        people.map((p) => p.insert),
        rooms.map((c) => c.insert),
      ),
      myId: me?.profile?._id,
      myName: me?.profile?.name,
      canReact: !!me?.canParticipate,
    };
  }, [attendees, channels, me?.profile?._id, me?.profile?.name, me?.canParticipate]);
}

// The chat fills the screen under the top bar: channels on the left, the channel in the middle,
// and an open thread on the right. On phones each of those is its own screen.
export function Chat({ slug, threadId }: { slug: string; threadId?: string }) {
  const channels = useQuery(api.chat.channels);
  const data = useQuery(api.chat.messages, { slug });
  const me = useQuery(api.profiles.me);
  const threadHref = (id: string) => `/chat/${slug}/${id}`;
  const canPost = !!me?.canParticipate;
  const signedIn = !!me;
  const mentionData = useMentionData(channels, me ?? undefined);
  // One room per channel, thread pane included; typing says which composer.
  const presence = usePresence(`chat:${slug}`);
  const rooms = useQuery(api.presence.rooms, { prefix: "chat:" });

  return (
    <MentionsContext.Provider value={mentionData}>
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
              <Link href="/chat/site" className="underline">
                Go to #site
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
    </MentionsContext.Provider>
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
export function Scroller({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto overscroll-contain">
      <div className="px-2 pt-2 pb-4 sm:px-3">{children}</div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-muted px-4 py-10 text-center sm:px-6">{children}</p>;
}

export function MessageList({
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
          prev.agentName === m.agentName &&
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

export function MessageRow({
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
  // Sent by the author's agent over MCP: "Austin's Claude", in blue.
  const agent = bot || !!m.agentName;
  const name = `${m.author?.name ?? "Someone"}${m.agentName ? `’s ${m.agentName}` : ""}`;
  const { pattern, myId, myName, canReact } = useContext(MentionsContext);
  const remove = useMutation(api.chat.remove);
  const toggleReaction = useMutation(api.chat.toggleReaction);
  const react = (emoji: string) => void toggleReaction({ messageId: m._id, emoji });
  const [picker, setPicker] = useState<DOMRect | null>(null);
  const mine = !!myId && m.authorId === myId && !m.improvementId && !m.replyCount;
  const forMe = !mine && !!myName && !m.improvementId && mentions(m.body, myName);
  const canThread = !!threadHref && !!canReply && !m.replyCount;
  const onThreadClick = useThreadClick(m._id);
  return (
    <div
      className={`group relative grid grid-cols-[36px_minmax(0,1fr)] gap-x-3 rounded-xl px-2 sm:px-3 ${
        grouped ? "py-0.5" : "mt-2 pt-2 pb-1"
      } ${open ? "bg-agent-tint" : forMe ? "bg-human-tint" : "hover:bg-surface-2"}`}
    >
      <div className="pt-0.5">
        {grouped ? (
          <time className="text-muted block pt-1 text-right text-[10px] opacity-0 group-hover:opacity-100">
            {clock(m._creationTime)}
          </time>
        ) : bot ? (
          <Logo size={36} />
        ) : (
          <Avatar name={m.author?.name ?? "Someone"} image={m.author?.image} size={36} />
        )}
      </div>
      <div className="min-w-0">
        {!grouped && (
          <p className="flex items-baseline gap-2 leading-tight">
            <span
              className={`font-semibold ${agent ? "text-agent-text" : ""} ${bot ? "font-bot" : ""}`}
            >
              {name}
            </span>
            <time className="text-muted text-xs">{clock(m._creationTime)}</time>
            {canReact && (
              <button
                type="button"
                onClick={(e) => setPicker(e.currentTarget.getBoundingClientRect())}
                className="text-muted ml-auto hidden text-xs pointer-coarse:inline"
              >
                React
              </button>
            )}
            {canThread && threadHref && (
              <Link
                href={threadHref(m._id)}
                onClick={onThreadClick}
                className={`text-muted hidden text-xs no-underline pointer-coarse:inline ${canReact ? "" : "ml-auto"}`}
              >
                Reply
              </Link>
            )}
            {mine && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm("Delete this message?")) void remove({ id: m._id });
                }}
                className={`text-muted hidden text-xs pointer-coarse:inline ${canThread || canReact ? "" : "ml-auto"}`}
              >
                Delete
              </button>
            )}
          </p>
        )}
        {m.improvementId ? (
          <BotCardById id={m.improvementId} />
        ) : (
          m.body && (
            <div
              className={`chat-prose mt-0.5 max-w-[72ch] ${bot ? "font-bot" : "font-serif"} text-[13.5px] leading-[1.55] break-words`}
            >
              <ChatText text={m.body} pattern={pattern} myName={myName} />
            </div>
          )
        )}
        {m.imageUrls.length > 0 && <MessageImages urls={m.imageUrls} />}
        {m.reactions.length > 0 && (
          <div className="mt-1 mb-0.5 flex flex-wrap gap-1">
            <ReactionChips
              reactions={m.reactions.map((r) => ({ ...r, key: r.emoji }))}
              myProfileId={myId}
              canReact={!!canReact}
              onToggle={react}
            />
          </div>
        )}
        {threadHref && !!m.replyCount && (
          <Link
            href={threadHref(m._id)}
            onClick={onThreadClick}
            className="text-agent-text border-agent-tint-2 hover:bg-agent-tint mt-1.5 mb-0.5 inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-sm font-medium no-underline"
          >
            <ThreadIcon />
            {m.replyCount} {m.replyCount === 1 ? "reply" : "replies"}
          </Link>
        )}
      </div>
      {(canThread || mine || canReact) && (
        <div
          className={`border-line absolute top-1 right-2 flex overflow-hidden rounded-lg border bg-white text-xs shadow-sm group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:hidden ${picker ? "opacity-100" : "opacity-0"}`}
        >
          {canReact && (
            <button
              type="button"
              title="Add a reaction"
              aria-label="Add a reaction"
              onClick={(e) => setPicker(e.currentTarget.getBoundingClientRect())}
              className="text-muted hover:text-agent-text flex items-center px-2 py-1"
            >
              <SmileyPlus size={15} />
            </button>
          )}
          {canThread && threadHref && (
            <Link
              href={threadHref(m._id)}
              onClick={onThreadClick}
              aria-label={`Reply to ${name} in a thread`}
              className="text-muted hover:text-agent-text border-line flex items-center gap-1.5 px-2 py-1 no-underline not-first:border-l"
            >
              <ThreadIcon />
              Reply
            </Link>
          )}
          {mine && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm("Delete this message?")) void remove({ id: m._id });
              }}
              className="text-muted hover:text-reject border-line px-2 py-1 not-first:border-l"
            >
              Delete
            </button>
          )}
        </div>
      )}
      {picker && <EmojiPicker anchor={picker} onPick={react} onClose={() => setPicker(null)} />}
    </div>
  );
}

// Attached images, each opening full size in a new tab.
function MessageImages({ urls }: { urls: string[] }) {
  return (
    <div className="mt-1.5 mb-0.5 flex flex-wrap gap-2">
      {urls.map((url) => (
        <a
          key={url}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="border-line block overflow-hidden rounded-xl border bg-white"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- Convex storage URLs, any size */}
          <img
            src={url}
            alt=""
            loading="lazy"
            className={`block w-auto object-contain ${
              urls.length === 1 ? "max-h-80 max-w-full sm:max-w-[min(100%,28rem)]" : "h-36 max-w-60"
            }`}
          />
        </a>
      ))}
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
  const router = useRouter();
  // Escape closes the thread, unless something else (like the suggestion menu) used it.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) router.push(closeHref);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, closeHref]);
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

// The text being typed after an @ or # just before the caret, if any (up to two words, for full names).
function activeToken(text: string) {
  const m = /(?:^|[^\p{L}\p{N}_@#])([@#])([^\s@#]*(?: [^\s@#]*)?)$/u.exec(text);
  return m ? { kind: m[1] as "@" | "#", query: m[2], length: m[2].length + 1 } : null;
}

function matchSuggestions(list: Suggestion[], query: string) {
  const q = query.toLowerCase();
  return list
    .filter((s) => {
      const label = s.label.toLowerCase();
      return (
        label.startsWith(q) ||
        s.insert.toLowerCase().startsWith(q) ||
        label.split(/\s+/).some((w) => w.startsWith(q))
      );
    })
    .slice(0, 6);
}

const draftKey = (id: string) => `chat-draft:${id}`;
function readDraft(id: string) {
  try {
    return typeof window === "undefined" ? "" : (window.localStorage.getItem(draftKey(id)) ?? "");
  } catch {
    return "";
  }
}
function saveDraft(id: string, editor: Editor | null) {
  try {
    if (editor && !editor.isEmpty)
      window.localStorage.setItem(draftKey(id), JSON.stringify(editor.getJSON()));
    else window.localStorage.removeItem(draftKey(id));
  } catch {}
}

const pagePath = (url: string) => {
  const { pathname, search } = new URL(url);
  return pathname + search;
};

const isTouch = () => window.matchMedia("(pointer: coarse)").matches;

export function Composer({
  channelId,
  parentId,
  placeholder,
  canPost,
  signedIn,
  threadHref,
  presence,
  fromUrl,
}: {
  channelId: Id<"channels">;
  parentId?: Id<"messages">;
  placeholder: string;
  canPost: boolean;
  signedIn: boolean;
  threadHref?: (id: string) => string;
  presence: Presence;
  // The page the message is written from, offered as context (the floating chat sets it).
  fromUrl?: string;
}) {
  const send = useMutation(api.chat.send);
  const router = useRouter();
  const openThread = useContext(OpenThreadContext);
  const [withFrom, setWithFrom] = useState(true);
  const editor = useRef<Editor | null>(null);
  const draftId = parentId ?? channelId;
  const [initial] = useState(() => draftContent(readDraft(draftId)));
  const [body, setBody] = useState("");
  // The caret's paragraph up to the caret, and where that paragraph starts.
  const [before, setBefore] = useState<{ text: string; at: number } | null>(null);
  const [marks, setMarks] = useState<Record<string, boolean>>({}); // lights up toolbar buttons
  const [picked, setPicked] = useState(0);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attached, setAttached] = useState<Attachment[]>([]);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const uploadImage = useUploadImage();
  const { people, channels } = useContext(MentionsContext);
  const uploading = attached.some((a) => !a.uploaded);
  const canSend = (!!body.trim() || attached.length > 0) && !uploading;

  const token = before ? activeToken(before.text) : null;
  const tokenAt = token && before ? before.at + before.text.length - token.length : null;
  const options =
    token && tokenAt !== dismissed
      ? matchSuggestions(token.kind === "@" ? people : channels, token.query)
      : [];
  const open = options.length > 0 && !(options.length === 1 && options[0].insert === token?.query);
  const active = Math.min(picked, options.length - 1);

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
  const typing = <Typing rows={presence.peers} where={where} />;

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

  function changed(ed: Editor) {
    setBody(toMessageText(ed.getJSON()));
    const text = textBeforeCaret(ed);
    setBefore(text === null ? null : { text, at: ed.state.selection.$from.start() });
    setMarks(
      Object.fromEntries(
        [
          "bold",
          "italic",
          "strike",
          "link",
          "bulletList",
          "orderedList",
          "blockquote",
          "code",
          "codeBlock",
        ].map((m) => [m, ed.isActive(m)]),
      ),
    );
    saveDraft(draftId, ed);
    typed(ed.getText());
  }

  function choose(s: Suggestion) {
    const ed = editor.current;
    if (!token || !ed) return;
    insertMention(ed, token.length, token.kind, s.insert);
    setPicked(0);
  }

  // A space right after a full name typed by hand turns it into a pill too.
  function onSpace(ed: Editor) {
    const text = textBeforeCaret(ed);
    const t = text === null ? null : activeToken(text);
    if (!t) return false;
    const list = t.kind === "@" ? people : channels;
    const hit = list.find((s) => s.insert.toLowerCase() === t.query.toLowerCase());
    if (!hit) return false;
    insertMention(ed, t.length, t.kind, hit.insert);
    return true;
  }

  // Uploads images as soon as they're pasted, dropped or picked; the message sends once they're up.
  function attach(files: File[]) {
    const room = MAX_ATTACHMENTS - attached.length;
    if (files.length > room) setError(`Attach up to ${MAX_ATTACHMENTS} images at a time.`);
    else setError(null);
    for (const file of files.slice(0, Math.max(0, room))) {
      const key = `${Date.now()}-${Math.random()}`;
      const preview = URL.createObjectURL(file);
      setAttached((xs) => [...xs, { key, preview }]);
      uploadImage(file).then(
        (uploaded) => setAttached((xs) => xs.map((a) => (a.key === key ? { ...a, uploaded } : a))),
        (e) => {
          URL.revokeObjectURL(preview);
          setAttached((xs) => xs.filter((a) => a.key !== key));
          setError(uploadError(e));
        },
      );
    }
    editor.current?.commands.focus();
  }

  function detach(key: string) {
    setAttached((xs) => {
      const gone = xs.find((a) => a.key === key);
      if (gone) URL.revokeObjectURL(gone.preview);
      return xs.filter((a) => a.key !== key);
    });
  }

  async function submit() {
    const ed = editor.current;
    if (!canSend || !ed) return;
    const from = fromUrl && withFrom ? fromUrl : null;
    const text = from ? `${body.trim()}\n\nSent from ${from}`.trim() : body.trim();
    const doc = ed.getJSON();
    const sending = attached;
    const images = sending.flatMap((a) => (a.uploaded ? [a.uploaded.storageId] : []));
    ed.commands.clearContent(true);
    setAttached([]);
    setError(null);
    try {
      const id = await send({
        channelId,
        body: text,
        parentId,
        ...(images.length ? { images } : {}),
      });
      sending.forEach((a) => URL.revokeObjectURL(a.preview));
      // The bot answers in the message's thread, so open it. A reply is already in its thread.
      if (id && !parentId && mentionsBot(text)) {
        if (openThread) openThread(id);
        else if (threadHref) router.push(threadHref(id));
      }
    } catch (e) {
      editor.current?.commands.setContent(doc, { emitUpdate: true });
      setAttached(sending);
      setError(e instanceof ConvexError ? String(e.data) : "Your message didn't send. Try again.");
    }
  }

  function onKeyDown(e: globalThis.KeyboardEvent, ed: Editor) {
    if (e.isComposing) return false;
    if (open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const n = options.length;
        setPicked((active + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
        return true;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        choose(options[active]);
        return true;
      }
      if (e.key === "Escape") {
        e.preventDefault(); // so the thread stays open
        setDismissed(tokenAt);
        return true;
      }
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      toggleLink(ed);
      return true;
    }
    if (e.key !== "Enter") return false;
    // Enter sends on a keyboard; on phones the return key makes a new line and the button sends.
    if (e.shiftKey || isTouch()) return newLine(ed);
    void submit();
    return true;
  }

  const tool = (label: string, isActive: boolean, run: (ed: Editor) => void, icon: ReactNode) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={isActive}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => editor.current && run(editor.current)}
      className="text-muted hover:text-ink hover:bg-surface aria-pressed:bg-surface aria-pressed:text-ink flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm"
    >
      {icon}
    </button>
  );

  return (
    <div className="relative px-3 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
      {open && (
        <ul
          id={`suggest-${draftId}`}
          role="listbox"
          aria-label={token?.kind === "@" ? "People" : "Channels"}
          className="border-line absolute right-3 bottom-full left-3 z-10 mb-1 overflow-hidden rounded-xl border bg-white py-1 shadow-[0_4px_16px_rgba(17,17,17,0.08)] sm:right-5 sm:left-5"
        >
          {options.map((s, i) => (
            <li
              key={s.key}
              id={`suggest-${draftId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(s);
              }}
              onMouseEnter={() => setPicked(i)}
              className="aria-selected:bg-agent-tint flex cursor-pointer items-center gap-2.5 px-3 py-1.5"
            >
              {token?.kind === "#" ? (
                <span aria-hidden className="text-muted w-6 text-center">
                  #
                </span>
              ) : s.key === "bot" ? (
                <Logo size={24} />
              ) : (
                <Avatar name={s.label} image={s.image} size={24} />
              )}
              <span className="font-medium">{s.label}</span>
              {s.hint && <span className="text-muted min-w-0 truncate text-sm">{s.hint}</span>}
            </li>
          ))}
        </ul>
      )}
      {typing}
      {fromUrl && withFrom && (
        <p className="text-muted flex items-center gap-1.5 px-1 pb-1.5 text-xs">
          <span className="min-w-0 truncate">
            Adds “Sent from <span className="text-ink">{pagePath(fromUrl)}</span>”
          </span>
          <button
            type="button"
            onClick={() => setWithFrom(false)}
            aria-label="Don’t add this page"
            title="Don’t add this page"
            className="hover:text-ink hover:bg-surface -my-1 rounded p-1"
          >
            <svg width="10" height="10" viewBox="0 0 16 16" aria-hidden>
              <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        onDragOver={(e) => {
          if (!Array.from(e.dataTransfer.types).includes("Files")) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(e) => {
          setDragging(false);
          const files = imageFiles(e.dataTransfer);
          if (!files.length) return;
          e.preventDefault();
          attach(files);
        }}
        className={`focus-within:border-agent rounded-2xl border bg-white shadow-[0_1px_2px_rgba(17,17,17,0.04)] ${
          dragging ? "border-agent bg-agent-tint" : "border-line"
        }`}
      >
        {attached.length > 0 && (
          <ul aria-label="Attached images" className="flex flex-wrap gap-2 px-3 pt-3">
            {attached.map((a) => (
              <li key={a.key} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- a local preview */}
                <img
                  src={a.preview}
                  alt=""
                  className={`border-line h-16 w-16 rounded-lg border object-cover ${
                    a.uploaded ? "" : "opacity-50"
                  }`}
                />
                {!a.uploaded && (
                  <span className="text-muted absolute inset-0 flex items-center justify-center text-[11px] font-medium">
                    Uploading…
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => detach(a.key)}
                  aria-label="Remove image"
                  className="bg-ink absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full text-white shadow"
                >
                  <svg width="10" height="10" viewBox="0 0 16 16" aria-hidden>
                    <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2.25" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={open ? `suggest-${draftId}` : undefined}
          aria-activedescendant={open ? `suggest-${draftId}-${active}` : undefined}
          className="flex px-2.5 pt-2"
        >
          <ChatEditor
            initial={initial}
            placeholder={placeholder}
            autoFocus={typeof window !== "undefined" && !isTouch()}
            editorRef={editor}
            onChange={changed}
            onKeyDown={onKeyDown}
            onSpace={onSpace}
            onPasteFiles={(e) => {
              const files = imageFiles("clipboardData" in e ? e.clipboardData : e.dataTransfer);
              if (!files.length) return false;
              e.preventDefault();
              if (!("clipboardData" in e)) setDragging(false);
              attach(files);
              return true;
            }}
            onFocusChange={(focused) => setDismissed(focused ? null : tokenAt)}
          />
        </div>
        <div className="flex items-center gap-0.5 px-1.5 pt-0.5 pb-1.5">
          <button
            type="button"
            onClick={() => picker.current?.click()}
            aria-label="Attach images"
            title="Attach images (or paste or drop them here)"
            className="text-muted hover:text-ink hover:bg-surface flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
          >
            <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
              <rect
                x="2.75"
                y="3.75"
                width="14.5"
                height="12.5"
                rx="2"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              />
              <circle cx="7.25" cy="8" r="1.5" fill="currentColor" />
              <path
                d="m3.5 14.5 4.25-4 3 2.75 2.5-2.25 3.5 3.25"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <input
            ref={picker}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (files.length) attach(files);
            }}
          />
          <span className="bg-line mx-1 h-5 w-px" />
          {tool(
            "Bold (⌘B)",
            !!marks.bold,
            (e) => e.chain().focus().toggleBold().run(),
            <span className="font-bold">B</span>,
          )}
          {tool(
            "Italic (⌘I)",
            !!marks.italic,
            (e) => e.chain().focus().toggleItalic().run(),
            <span className="font-serif text-[15px] italic">I</span>,
          )}
          {tool(
            "Strikethrough",
            !!marks.strike,
            (e) => e.chain().focus().toggleStrike().run(),
            <span className="line-through">S</span>,
          )}
          {tool(
            "Link (⌘K)",
            !!marks.link,
            toggleLink,
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
              <path
                d="M6.75 9.25a2.75 2.75 0 0 0 3.9 0l2-2a2.75 2.75 0 0 0-3.9-3.9l-.5.5M9.25 6.75a2.75 2.75 0 0 0-3.9 0l-2 2a2.75 2.75 0 0 0 3.9 3.9l.5-.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>,
          )}
          {tool(
            "Bulleted list",
            !!marks.bulletList,
            (e) => e.chain().focus().toggleBulletList().run(),
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
              <circle cx="3" cy="4" r="1.1" fill="currentColor" />
              <circle cx="3" cy="8" r="1.1" fill="currentColor" />
              <circle cx="3" cy="12" r="1.1" fill="currentColor" />
              <path d="M6 4h8M6 8h8M6 12h8" stroke="currentColor" strokeWidth="1.5" />
            </svg>,
          )}
          {tool(
            "Numbered list",
            !!marks.orderedList,
            (e) => e.chain().focus().toggleOrderedList().run(),
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
              <text x="0.5" y="6" fontSize="5.5" fontFamily="inherit" fill="currentColor">
                1
              </text>
              <text x="0.5" y="13.5" fontSize="5.5" fontFamily="inherit" fill="currentColor">
                2
              </text>
              <path d="M6 4h8M6 11.5h8" stroke="currentColor" strokeWidth="1.5" />
            </svg>,
          )}
          <span className="hidden sm:contents">
            {tool(
              "Quote",
              !!marks.blockquote,
              (e) => e.chain().focus().toggleBlockquote().run(),
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                <path d="M3 3v10" stroke="currentColor" strokeWidth="2" />
                <path d="M6.5 5h7M6.5 8h7M6.5 11h5" stroke="currentColor" strokeWidth="1.5" />
              </svg>,
            )}
            {tool(
              "Code (⌘E)",
              !!marks.code || !!marks.codeBlock,
              (e) =>
                e.state.selection.empty && !e.isActive("code")
                  ? e.chain().focus().toggleCodeBlock().run()
                  : e.chain().focus().toggleCode().run(),
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                <path
                  d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>,
            )}
          </span>
          <button
            type="submit"
            disabled={!canSend}
            aria-label="Send"
            className="bg-ink hover:bg-agent disabled:bg-surface disabled:text-muted ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white transition-colors"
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
        </div>
      </form>
      {error && <p className="text-reject mt-1.5 px-1 text-sm">{error}</p>}
    </div>
  );
}

const MAX_ATTACHMENTS = 10;
type Attachment = { key: string; preview: string; uploaded?: Uploaded };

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
