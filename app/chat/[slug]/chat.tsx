"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Avatar } from "@/components/avatar";
import { BotCardById } from "@/components/bot-card";
import { Linkify } from "@/components/linkify";
import { Logo } from "@/components/logo";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { FunctionReturnType } from "convex/server";

type Message = NonNullable<FunctionReturnType<typeof api.chat.messages>>["messages"][number];

const mentionsBot = (text: string) => /(^|[^\w@])@bot\b/i.test(text);

export function Chat({ slug, threadId }: { slug: string; threadId?: string }) {
  const channels = useQuery(api.chat.channels);
  const data = useQuery(api.chat.messages, { slug });
  const me = useQuery(api.profiles.me);
  const bottom = useRef<HTMLDivElement>(null);
  const count = data?.messages.length ?? 0;

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [count, slug]);

  const threadHref = (id: string) => `/chat/${slug}/${id}`;

  return (
    <main
      className={`mx-auto grid h-[calc(100dvh-57px)] max-w-[1360px] grid-cols-[150px_1fr] md:grid-cols-[200px_1fr] ${
        threadId ? "lg:grid-cols-[200px_1fr_400px]" : ""
      }`}
    >
      <aside className="border-line border-r px-3 py-6">
        <p className="text-muted px-2 text-sm">Channels</p>
        <ul className="mt-2 space-y-0.5">
          {channels?.map((c) => (
            <li key={c._id}>
              <Link
                href={`/chat/${c.slug}`}
                className={`block rounded-lg px-2 py-1.5 no-underline ${
                  c.slug === slug ? "bg-ink text-white hover:text-white" : "hover:bg-surface"
                }`}
              >
                # {c.name}
              </Link>
            </li>
          ))}
        </ul>
        <Link href="/improvements" className="text-muted mt-6 block px-2 text-sm no-underline">
          What @bot has done
        </Link>
      </aside>

      <section className={`min-h-0 flex-col ${threadId ? "hidden lg:flex" : "flex"}`}>
        {data === null ? (
          <p className="text-muted p-8">No channel called #{slug}.</p>
        ) : (
          <>
            <header className="border-line border-b px-6 py-4">
              <h1 className="text-lg font-semibold"># {data?.channel.name ?? slug}</h1>
              <p className="text-muted text-sm">{data?.channel.description}</p>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
              {data && data.messages.length === 0 && (
                <p className="text-muted">Nothing here yet. Say hello.</p>
              )}
              <MessageList
                messages={data?.messages ?? []}
                threadHref={threadHref}
                openThread={threadId}
              />
              <div ref={bottom} />
            </div>
            {data && (
              <Composer
                channelId={data.channel._id}
                placeholder={`Message #${data.channel.name}`}
                canPost={!!me?.canParticipate}
                signedIn={!!me}
                threadHref={threadHref}
              />
            )}
          </>
        )}
      </section>

      {threadId && data && (
        <Thread
          id={threadId}
          channelId={data.channel._id}
          closeHref={`/chat/${slug}`}
          canPost={!!me?.canParticipate}
          signedIn={!!me}
        />
      )}
    </main>
  );
}

function MessageList({
  messages,
  threadHref,
  openThread,
}: {
  messages: Message[];
  threadHref?: (id: string) => string;
  openThread?: string;
}) {
  return (
    <ul>
      {messages.map((m, i) => {
        const prev = messages[i - 1];
        const grouped =
          prev &&
          !m.improvementId &&
          prev.authorId === m.authorId &&
          m._creationTime - prev._creationTime < 5 * 60_000;
        return (
          <li
            key={m._id}
            className={`grid grid-cols-[40px_1fr] gap-x-3 rounded-lg ${grouped ? "" : "mt-4"} ${
              openThread === m._id ? "bg-agent-tint" : ""
            }`}
          >
            {grouped ? (
              <span />
            ) : m.author?.bot ? (
              <Logo size={36} />
            ) : (
              <Avatar name={m.author?.name ?? "?"} image={m.author?.image} size={36} />
            )}
            <div className="min-w-0">
              {!grouped && (
                <p>
                  <span className="font-semibold">{m.author?.name ?? "Someone"}</span>{" "}
                  <time className="text-muted text-xs">{formatTime(m._creationTime)}</time>
                </p>
              )}
              {m.improvementId ? (
                <BotCardById id={m.improvementId} />
              ) : (
                <p className="font-serif text-[1.05rem] leading-snug break-words whitespace-pre-wrap">
                  <Linkify text={m.body} />
                </p>
              )}
              {threadHref && (
                <Link
                  href={threadHref(m._id)}
                  className={`text-sm no-underline ${
                    m.replyCount
                      ? "text-agent-text font-medium"
                      : "text-muted opacity-0 hover:opacity-100 focus:opacity-100"
                  }`}
                >
                  {m.replyCount
                    ? `${m.replyCount} ${m.replyCount === 1 ? "reply" : "replies"}`
                    : "Reply in thread"}
                </Link>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Thread({
  id,
  channelId,
  closeHref,
  canPost,
  signedIn,
}: {
  id: string;
  channelId: Id<"channels">;
  closeHref: string;
  canPost: boolean;
  signedIn: boolean;
}) {
  const data = useQuery(api.chat.thread, { id });
  const bottom = useRef<HTMLDivElement>(null);
  const count = data?.replies.length ?? 0;
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [count, id]);
  return (
    <section className="border-line flex min-h-0 flex-col border-l">
      <header className="border-line flex items-center justify-between border-b px-6 py-4">
        <h2 className="text-lg font-semibold">Thread</h2>
        <Link href={closeHref} className="text-muted text-sm no-underline">
          Close
        </Link>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
        {data === null && <p className="text-muted">This thread is gone.</p>}
        {data && <MessageList messages={[data.root, ...data.replies]} />}
        <div ref={bottom} />
      </div>
      {data && (
        <Composer
          channelId={channelId}
          parentId={data.root._id}
          placeholder="Reply"
          canPost={canPost}
          signedIn={signedIn}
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
}: {
  channelId: Id<"channels">;
  parentId?: Id<"messages">;
  placeholder: string;
  canPost: boolean;
  signedIn: boolean;
  threadHref?: (id: string) => string;
}) {
  const send = useMutation(api.chat.send);
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!canPost)
    return (
      <p className="border-line text-muted border-t px-6 py-4">
        {signedIn ? (
          "Chat opens once your RSVP is accepted."
        ) : (
          <>
            <Link href={`/sign-in?next=/chat`} className="underline">
              Sign in
            </Link>{" "}
            to chat. Accepted attendees can post.
          </>
        )}
      </p>
    );

  async function submit() {
    const text = body.trim();
    if (!text) return;
    setBody("");
    setError(null);
    try {
      const id = await send({ channelId, body: text, parentId });
      // The bot answers in the message's thread, so open it.
      if (id && threadHref && mentionsBot(text)) router.push(threadHref(id));
    } catch (e) {
      setBody(text);
      setError(e instanceof ConvexError ? String(e.data) : "Couldn't send.");
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit();
    }
  }

  return (
    <div className="border-line border-t px-6 py-4">
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={onKeyDown}
        rows={2}
        placeholder={placeholder}
        className="border-line focus:border-agent w-full resize-none rounded-xl border bg-white px-4 py-3 focus:outline-none"
      />
      <p className="text-muted mt-1 text-xs">
        Mention <span className="font-mono">@bot</span> to ask a question or ask for a change to
        this site.
      </p>
      {error && <p className="text-reject mt-1 text-sm">{error}</p>}
    </div>
  );
}

function formatTime(t: number) {
  const d = new Date(t);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : d.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
