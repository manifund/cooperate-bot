import Link from "next/link";
import type { ReactNode } from "react";
import { Linkify } from "@/components/linkify";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Finds @Name mentions (known names only, longest first) and #channel links in chat text.
// "#channel/<messageId>" links to that thread but still reads as "#channel".
export function mentionPattern(names: string[], channels: string[]) {
  const alt = (xs: string[]) =>
    [...new Set(xs)]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)
      .map(escape)
      .join("|");
  const people = alt(names);
  const rooms = alt(channels);
  const parts = [people && `@(${people})`, rooms && `#(${rooms})(?:/([a-z0-9]{20,}))?`]
    .filter(Boolean)
    .join("|");
  if (!parts) return null;
  return new RegExp(`(?<![\\p{L}\\p{N}_@#])(?:${parts})(?![\\p{L}\\p{N}_])`, "giu");
}

// Message text with mentions and channels highlighted, and links made clickable.
export function ChatText({
  text,
  pattern,
  myName,
}: {
  text: string;
  pattern: RegExp | null;
  myName?: string;
}) {
  if (!pattern) return <Linkify text={text} />;
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    const at = m.index ?? 0;
    if (at > last) out.push(<Linkify key={`t${at}`} text={text.slice(last, at)} />);
    if (m[1] !== undefined) {
      const me = !!myName && m[1].toLowerCase() === myName.toLowerCase();
      out.push(
        <span
          key={`m${at}`}
          className={`rounded px-0.5 font-sans text-[0.95em] font-medium ${
            me ? "bg-human-tint-2 text-ink" : "bg-agent-tint text-agent-text"
          }`}
        >
          {m[0]}
        </span>,
      );
    } else {
      out.push(
        <Link
          key={`c${at}`}
          href={`/chat/${m[2].toLowerCase()}${m[3] ? `/${m[3]}` : ""}`}
          className="bg-agent-tint text-agent-text rounded px-0.5 font-sans text-[0.95em] font-medium no-underline hover:underline"
        >
          #{m[2]}
        </Link>,
      );
    }
    last = at + m[0].length;
  }
  if (last < text.length) out.push(<Linkify key="end" text={text.slice(last)} />);
  return <>{out}</>;
}

// Whether the text mentions this name.
export function mentions(text: string, name: string) {
  return new RegExp(`(?<![\\p{L}\\p{N}_@#])@${escape(name)}(?![\\p{L}\\p{N}_])`, "iu").test(text);
}
