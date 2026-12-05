import Link from "next/link";
import type { ReactNode } from "react";
import { Linkify, SiteLink } from "@/components/linkify";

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

type Ctx = { pattern: RegExp | null; myName?: string };

// A message: plain text with light Markdown (what the composer writes): - and 1. lists,
// > quotes, ``` code blocks, **bold**, _italic_, ~~strike~~, `code` and [links](https://…).
// Mentions show as pills and bare links are clickable. Single newlines are kept.
export function ChatText({
  text,
  pattern,
  myName,
}: {
  text: string;
  pattern: RegExp | null;
  myName?: string;
}) {
  return <Blocks src={text} ctx={{ pattern, myName }} />;
}

function Blocks({ src, ctx }: { src: string; ctx: Ctx }) {
  return (
    <>
      {parseBlocks(src).map((b, i) => {
        if (b.type === "code")
          return (
            <pre key={i}>
              <code>{b.text}</code>
            </pre>
          );
        if (b.type === "quote")
          return (
            <blockquote key={i}>
              <Blocks src={b.text} ctx={ctx} />
            </blockquote>
          );
        if (b.type === "list") {
          const items = b.items.map((it, j) => (
            <li key={j}>
              <Inline text={it.text} ctx={ctx} />
              {it.children && <Blocks src={it.children} ctx={ctx} />}
            </li>
          ));
          return b.ordered ? (
            <ol key={i} start={b.start}>
              {items}
            </ol>
          ) : (
            <ul key={i}>{items}</ul>
          );
        }
        return (
          <p key={i}>
            <Inline text={b.text} ctx={ctx} />
          </p>
        );
      })}
    </>
  );
}

type Block =
  | { type: "p"; text: string }
  | { type: "code"; text: string }
  | { type: "quote"; text: string }
  | {
      type: "list";
      ordered: boolean;
      start?: number;
      items: { text: string; children?: string }[];
    };

const FENCE = /^\s*```/;
const QUOTE = /^>\s?/;
const ITEM = /^( *)([-*•]|(\d{1,9})[.)]) +(.*)$/;
const indentOf = (l: string) => /^ */.exec(l)![0].length;

function parseBlocks(src: string): Block[] {
  const lines = src.split("\n");
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    while (para.length && !para[0].trim()) para.shift();
    while (para.length && !para[para.length - 1].trim()) para.pop();
    if (para.length) out.push({ type: "p", text: para.join("\n") });
    para = [];
  };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (FENCE.test(line)) {
      flush();
      const body: string[] = [];
      i++;
      while (i < lines.length && !FENCE.test(lines[i])) body.push(lines[i++]);
      i++; // the closing fence
      out.push({ type: "code", text: body.join("\n") });
      continue;
    }
    if (QUOTE.test(line)) {
      flush();
      const body: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) body.push(lines[i++].replace(QUOTE, ""));
      out.push({ type: "quote", text: body.join("\n") });
      continue;
    }
    const m = ITEM.exec(line);
    if (m) {
      flush();
      const base = m[1].length;
      const ordered = !!m[3];
      const list: Extract<Block, { type: "list" }> = {
        type: "list",
        ordered,
        start: ordered && Number(m[3]) !== 1 ? Number(m[3]) : undefined,
        items: [],
      };
      while (i < lines.length) {
        const im = ITEM.exec(lines[i]);
        if (im && im[1].length === base && !!im[3] === ordered) {
          const children: string[] = [];
          i++;
          while (i < lines.length && lines[i].trim() && indentOf(lines[i]) > base)
            children.push(lines[i++]);
          const cut = Math.min(...children.map(indentOf));
          list.items.push({
            text: im[4],
            children: children.length ? children.map((l) => l.slice(cut)).join("\n") : undefined,
          });
        } else break;
      }
      out.push(list);
      continue;
    }
    para.push(line);
    i++;
  }
  flush();
  return out;
}

// `code`, [text](url), **bold**, ~~strike~~, _italic_ and *italic*. Delimiters hug their text,
// and _ and * don't count inside words (snake_case, URLs).
const INLINE =
  /`([^`\n]+)`|\[([^\]\n]+)\]\(((?:https?:\/\/|\/(?!\/))[^\s()]*)\)|\*\*(?=\S)([^]+?)(?<=\S)\*\*|~~(?=\S)([^]+?)(?<=\S)~~|(?<![\p{L}\p{N}_])_(?=[^\s_])([^]+?)(?<=[^\s_])_(?![\p{L}\p{N}_])|(?<![\p{L}\p{N}*])\*(?=[^\s*])([^]+?)(?<=[^\s*])\*(?![\p{L}\p{N}*])/gu;

function Inline({ text, ctx }: { text: string; ctx: Ctx }) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0;
    if (at > last) out.push(<Mentions key={`t${at}`} text={text.slice(last, at)} ctx={ctx} />);
    const [, code, label, href, bold, strike, em1, em2] = m;
    if (code !== undefined) out.push(<code key={at}>{code}</code>);
    else if (label !== undefined)
      out.push(
        <SiteLink key={at} href={href}>
          <Inline text={label} ctx={ctx} />
        </SiteLink>,
      );
    else if (bold !== undefined)
      out.push(
        <strong key={at}>
          <Inline text={bold} ctx={ctx} />
        </strong>,
      );
    else if (strike !== undefined)
      out.push(
        <s key={at}>
          <Inline text={strike} ctx={ctx} />
        </s>,
      );
    else
      out.push(
        <em key={at}>
          <Inline text={em1 ?? em2} ctx={ctx} />
        </em>,
      );
    last = at + m[0].length;
  }
  if (last < text.length) out.push(<Mentions key="end" text={text.slice(last)} ctx={ctx} />);
  return <>{out}</>;
}

// Plain text with mentions and channels as pills, and links made clickable.
function Mentions({ text, ctx: { pattern, myName } }: { text: string; ctx: Ctx }) {
  if (!pattern) return <Linkify text={text} />;
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    const at = m.index ?? 0;
    if (at > last) out.push(<Linkify key={`t${at}`} text={text.slice(last, at)} />);
    if (m[1] !== undefined) {
      const me = !!myName && m[1].toLowerCase() === myName.toLowerCase();
      out.push(
        <span key={`m${at}`} className={me ? "mention-pill is-me" : "mention-pill"}>
          {m[0]}
        </span>,
      );
    } else {
      out.push(
        <Link
          key={`c${at}`}
          href={`/chat/${m[2].toLowerCase()}${m[3] ? `/${m[3]}` : ""}`}
          className="mention-pill"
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
