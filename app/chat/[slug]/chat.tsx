"use client";

import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Avatar } from "@/components/avatar";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

export function Chat({ slug }: { slug: string }) {
  const channels = useQuery(api.chat.channels);
  const data = useQuery(api.chat.messages, { slug });
  const me = useQuery(api.profiles.me);
  const bottom = useRef<HTMLDivElement>(null);
  const count = data?.messages.length ?? 0;

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [count, slug]);

  return (
    <main className="mx-auto grid h-[calc(100dvh-57px)] max-w-6xl grid-cols-[180px_1fr] md:grid-cols-[220px_1fr]">
      <aside className="border-r border-mist px-3 py-6">
        <p className="px-2 text-sm text-canopy-soft">Channels</p>
        <ul className="mt-2 space-y-0.5">
          {channels?.map((c) => (
            <li key={c._id}>
              <Link
                href={`/chat/${c.slug}`}
                className={`block rounded-lg px-2 py-1.5 no-underline ${
                  c.slug === slug ? "bg-canopy text-sky" : "hover:bg-mist"
                }`}
              >
                # {c.name}
              </Link>
            </li>
          ))}
        </ul>
      </aside>

      <section className="flex min-h-0 flex-col">
        {data === null ? (
          <p className="p-8 text-canopy-soft">No channel called #{slug}.</p>
        ) : (
          <>
            <header className="border-b border-mist px-6 py-4">
              <h1 className="text-lg font-semibold">
                # {data?.channel.name ?? slug}
              </h1>
              <p className="text-sm text-canopy-soft">
                {data?.channel.description}
              </p>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
              {data && data.messages.length === 0 && (
                <p className="text-canopy-soft">
                  Nothing here yet. Say hello.
                </p>
              )}
              <ul>
                {data?.messages.map((m, i) => {
                  const prev = data.messages[i - 1];
                  const grouped =
                    prev &&
                    prev.authorId === m.authorId &&
                    m._creationTime - prev._creationTime < 5 * 60_000;
                  return (
                    <li
                      key={m._id}
                      className={`grid grid-cols-[40px_1fr] gap-x-3 ${grouped ? "" : "mt-4"}`}
                    >
                      {grouped ? (
                        <span />
                      ) : (
                        <Avatar
                          name={m.author?.name ?? "?"}
                          image={m.author?.image}
                          size={36}
                        />
                      )}
                      <div className="min-w-0">
                        {!grouped && (
                          <p>
                            <span className="font-semibold">
                              {m.author?.name ?? "Someone"}
                            </span>{" "}
                            <time className="text-xs text-canopy-soft">
                              {formatTime(m._creationTime)}
                            </time>
                          </p>
                        )}
                        <p className="font-serif text-[1.05rem] leading-snug break-words whitespace-pre-wrap">
                          {m.body}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div ref={bottom} />
            </div>
            {data && (
              <Composer
                channelId={data.channel._id}
                channelName={data.channel.name}
                canPost={!!me?.canParticipate}
                signedIn={!!me}
              />
            )}
          </>
        )}
      </section>
    </main>
  );
}

function Composer({
  channelId,
  channelName,
  canPost,
  signedIn,
}: {
  channelId: Id<"channels">;
  channelName: string;
  canPost: boolean;
  signedIn: boolean;
}) {
  const send = useMutation(api.chat.send);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!canPost)
    return (
      <p className="border-t border-mist px-6 py-4 text-canopy-soft">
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
      await send({ channelId, body: text });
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
    <div className="border-t border-mist px-6 py-4">
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={onKeyDown}
        rows={2}
        placeholder={`Message #${channelName}`}
        className="w-full resize-none rounded-xl border border-mist bg-paper px-4 py-3 focus:border-leaf focus:outline-none"
      />
      {error && <p className="mt-1 text-sm text-warn">{error}</p>}
    </div>
  );
}

function formatTime(t: number) {
  const d = new Date(t);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : d.toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
}
