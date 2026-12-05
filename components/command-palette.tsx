"use client";

import { Command } from "cmdk";
import { useConvex, useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { api } from "@/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { match, wordRanges, type Range } from "@/lib/match";
import { Avatar } from "./avatar";
import { OPEN_CHAT_DOCK } from "./chat-dock";
import { DocIcon, HomeIcon, MirrorIcon, PlusIcon, StubIcon } from "./icons";
import { AgentGlyph } from "./logo";

// ⌘K / Ctrl+K anywhere: jump to a memo, person, channel or page, find words inside memos and
// chat, or ask @bot. Titles, people and channels come down once (prefetched when the browser is
// idle, refreshed on every open) and are ranked on the client, so typing never waits on the
// network. Full-text hits (convex/search.ts#text) stream in underneath.
//
// Prefixes narrow it: ">" commands, "@" people, "#" channels. Tab flips the query into a question
// for @bot (posted in #site); Tab again goes back to searching.

export const OPEN_PALETTE = "command-palette-open";
export const openPalette = () => window.dispatchEvent(new Event(OPEN_PALETTE));

type Index = FunctionReturnType<typeof api.search.index>;
type Kind = "memo" | "person" | "channel" | "message" | "page" | "action" | "bot";
type Item = {
  id: string; // cmdk's value; unique
  kind: Kind;
  title: string;
  sub?: string;
  keywords?: string; // matched, never shown
  icon: ReactNode;
  href?: string;
  run?: () => unknown;
  ranges?: Range[];
  snippet?: { text: string; ranges: Range[] };
  score?: number;
  stale?: boolean;
};
type Section = { heading: string; items: Item[] };
type Recent = Pick<Item, "id" | "kind" | "title" | "sub" | "href"> & { image?: string | null };

const INDEX_CACHE = "cmdk-index";
const RECENT_KEY = "cmdk-recent";

function readRecent(): Recent[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
  } catch {
    return [];
  }
}
function remember(item: Item, image?: string | null) {
  if (!item.href || item.kind === "bot") return;
  const entry: Recent = {
    id: `recent:${item.href}`,
    kind: item.kind,
    title: item.title,
    sub: item.kind === "message" ? undefined : item.sub,
    href: item.href,
    image,
  };
  const next = [entry, ...readRecent().filter((r) => r.href !== item.href)].slice(0, 5);
  localStorage.setItem(RECENT_KEY, JSON.stringify(next));
}

const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export function useModKey() {
  return useSyncExternalStore(
    () => () => {},
    () => (isMac() ? "⌘" : "Ctrl "),
    () => "⌘",
  );
}

export function CommandPalette() {
  const router = useRouter();
  const pathname = usePathname();
  const convex = useConvex();
  const me = useQuery(api.profiles.me);
  const send = useMutation(api.chat.send);
  const mod = useModKey();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [value, setValue] = useState("");
  const [index, setIndex] = useState<Index | null>(null);
  const [recent, setRecent] = useState<Recent[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const newTab = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);

  // The index: from this tab's last visit at once, then fresh from Convex.
  const refresh = useCallback(() => {
    convex
      .query(api.search.index, {})
      .then((fresh) => {
        setIndex(fresh);
        sessionStorage.setItem(INDEX_CACHE, JSON.stringify(fresh));
      })
      .catch(() => {});
  }, [convex]);
  useEffect(() => {
    const cached = sessionStorage.getItem(INDEX_CACHE);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage is client-only
    if (cached) setIndex(JSON.parse(cached));
    const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1200));
    idle(refresh);
  }, [refresh]);

  const show = useCallback(() => {
    setOpen(true);
    setRecent(readRecent());
    refresh();
  }, [refresh]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        if (open) setOpen(false);
        else show();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE, show);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE, show);
    };
  }, [open, show]);
  // Start fresh each time it opens.
  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setQuery("");
      setError(null);
      setAsking(false);
    }
  };

  // Prefix modes.
  const mode = asking
    ? "ask"
    : query.startsWith(">")
      ? "commands"
      : query.startsWith("@")
        ? "people"
        : query.startsWith("#")
          ? "channels"
          : "all";
  const q = (mode === "all" || mode === "ask" ? query : query.slice(1)).trim();

  // Full text, a beat behind the keyboard. The last answer stays up (dimmed) while the next loads.
  const deferred = useDeferredValue(q);
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(deferred), 120);
    return () => clearTimeout(t);
  }, [deferred]);
  const wantText = open && mode === "all" && debounced.length >= 2;
  const textResult = useQuery(api.search.text, wantText ? { q: debounced } : "skip");
  const [lastText, setLastText] = useState<{
    q: string;
    r: NonNullable<typeof textResult>;
  } | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- keeping the last answer
    if (textResult) setLastText({ q: debounced, r: textResult });
  }, [textResult, debounced]);
  const text = wantText ? lastText : null;

  const canAsk = !!me?.canParticipate;
  const site = index?.channels.find((c) => c.slug === "site") ?? index?.channels[0];

  const askBot = useCallback(
    async (question: string) => {
      if (me === null) return router.push(`/sign-in?next=${encodeURIComponent(pathname)}`);
      if (!canAsk) return router.push("/rsvp");
      if (!site) return;
      setBusy("bot");
      setError(null);
      try {
        const id = await send({ channelId: site._id, body: `@bot ${question}` });
        setOpen(false);
        setQuery("");
        setAsking(false);
        if (id) router.push(`/chat/${site.slug}/${id}`);
      } catch (err) {
        setError(err instanceof ConvexError ? String(err.data) : "Couldn’t send that. Try again.");
      } finally {
        setBusy(null);
      }
    },
    [me, canAsk, site, send, router, pathname],
  );

  const sections = useMemo<Section[]>(() => {
    const pages: Item[] = [
      {
        id: "page:home",
        kind: "page",
        title: "Home",
        keywords: "homepage event",
        href: "/",
        icon: <HomeIcon />,
      },
      { id: "page:memos", kind: "page", title: "Memos", href: "/memos", icon: <DocIcon /> },
      {
        id: "page:schedule",
        kind: "page",
        title: "Schedule",
        keywords: "agenda program sessions time when",
        href: "/schedule",
        icon: <Clock />,
      },
      {
        id: "page:people",
        kind: "page",
        title: "People",
        keywords: "attendees who",
        href: "/people",
        icon: <People />,
      },
      {
        id: "page:chat",
        kind: "page",
        title: "Chat",
        keywords: "channels messages",
        href: "/chat",
        icon: <Bubble />,
      },
      {
        id: "page:improvements",
        kind: "page",
        title: "@bot runs",
        sub: "Every change @bot has made or tried",
        href: "/improvements",
        icon: <AgentGlyph size={16} />,
      },
      {
        id: "page:agents",
        kind: "page",
        title: "Agents",
        keywords: "mcp api keys ai",
        sub: "Connect your AI over MCP",
        href: "/agents",
        icon: <Slash />,
      },
      ...(me?.isAdmin
        ? [
            {
              id: "page:admin",
              kind: "page" as const,
              title: "RSVPs",
              keywords: "admin invites organizers",
              sub: "Organizers",
              href: "/admin",
              icon: <Check />,
            },
          ]
        : []),
    ];
    const actions: Item[] = [
      {
        id: "action:new-memo",
        kind: "action",
        title: "New memo",
        keywords: "create write propose session",
        sub: "Start a draft",
        href: "/memos/new",
        icon: <PlusIcon />,
      },
      ...(pathname.startsWith("/chat")
        ? []
        : [
            {
              id: "action:open-chat",
              kind: "action" as const,
              title: "Open chat",
              keywords: "message question bug",
              sub: "Without leaving this page",
              run: () => window.dispatchEvent(new Event(OPEN_CHAT_DOCK)),
              icon: <Bubble />,
            },
          ]),
      ...(me?.profile?.status !== "accepted"
        ? [
            {
              id: "action:rsvp",
              kind: "action" as const,
              title: "RSVP",
              sub: "Request an invite",
              href: "/rsvp",
              icon: <Check />,
            },
          ]
        : []),
    ];
    const memos: Item[] = (index?.memos ?? []).map((m) => ({
      id: `memo:${m._id}`,
      kind: "memo",
      title: m.title || "Untitled",
      sub: [m.draft ? "Draft" : null, m.author].filter(Boolean).join(" · ") || undefined,
      href: `/memos/${m.slug}`,
      icon: m.home ? (
        <HomeIcon />
      ) : m.draft ? (
        <StubIcon />
      ) : m.mirror ? (
        <MirrorIcon />
      ) : (
        <DocIcon />
      ),
    }));
    const people: Item[] = (index?.people ?? []).map((p) => ({
      id: `person:${p._id}`,
      kind: "person",
      title: p.name,
      sub: p.affiliation ?? undefined,
      href: `/people#${p._id}`,
      icon: <Avatar name={p.name} image={p.image} size={20} />,
    }));
    const channels: Item[] = (index?.channels ?? []).map((c) => ({
      id: `channel:${c._id}`,
      kind: "channel",
      title: `#${c.slug}`,
      sub: c.description,
      href: `/chat/${c.slug}`,
      icon: <Hash />,
    }));
    const recency = new Map(index?.memos.map((m) => [`memo:${m._id}`, m.updatedAt]));

    const rank = (items: Item[], weight = 0, keywords?: (i: Item) => string) =>
      items
        .flatMap((i) => {
          const hit = match(
            q,
            i.title.replace(/^#/, ""),
            keywords ? keywords(i) : `${i.sub ?? ""} ${i.keywords ?? ""}`,
          );
          return hit
            ? [{ ...i, score: hit.score + weight, ranges: shift(hit.ranges, i.title) }]
            : [];
        })
        .sort((a, b) => b.score! - a.score! || (recency.get(b.id) ?? 0) - (recency.get(a.id) ?? 0));

    const ask: Item = {
      id: "bot:ask",
      kind: "bot",
      title: q ? `Ask @bot: ${q}` : "Type a question for @bot",
      sub:
        me === null
          ? "Sign in to ask"
          : me && !canAsk
            ? "RSVP to ask"
            : `Posts in #${site?.slug ?? "site"} and opens the thread`,
      icon: <AgentGlyph size={18} />,
      run: () => (q ? askBot(q) : undefined),
    };
    if (mode === "ask") return [{ heading: "Ask @bot", items: [ask] }];
    // Nothing typed: where you've been, then where you might go.
    if (!q && mode === "all") {
      const recents: Item[] = recent.map((r) => ({
        ...r,
        icon:
          r.kind === "person" ? (
            <Avatar name={r.title} image={r.image} size={20} />
          ) : (
            iconFor(r.kind)
          ),
      }));
      const latest = [...memos]
        .sort((a, b) => (recency.get(b.id) ?? 0) - (recency.get(a.id) ?? 0))
        .filter((m) => !recent.some((r) => r.href === m.href))
        .slice(0, 4);
      return [
        { heading: "Recent", items: recents },
        { heading: "Recently edited memos", items: latest },
        { heading: "Actions", items: actions },
        { heading: "Go to", items: pages },
      ];
    }
    if (mode === "commands")
      return [
        { heading: "Actions", items: rank(actions) },
        { heading: "Go to", items: rank(pages) },
      ];
    if (mode === "people") return [{ heading: "People", items: rank(people, 0) }];
    if (mode === "channels") return [{ heading: "Channels", items: rank(channels) }];

    // Instant results, sections ordered by their best hit.
    const instant: Section[] = [
      { heading: "Memos", items: rank(memos, 2).slice(0, 6) },
      { heading: "People", items: rank(people).slice(0, 5) },
      { heading: "Channels", items: rank(channels, 0, () => "").slice(0, 4) },
      {
        heading: "Commands",
        items: rank([...actions, ...pages], 1).slice(0, 5),
      },
    ]
      .filter((s) => s.items.length)
      .sort((a, b) => b.items[0].score! - a.items[0].score!);

    const shown = new Set(instant.flatMap((s) => s.items.map((i) => i.href)));
    const stale = !!text && text.q !== q;
    const inMemos: Item[] = (text?.r.memos ?? [])
      .filter((m) => !shown.has(`/memos/${m.slug}`))
      .slice(0, 5)
      .map((m) => ({
        id: `text-memo:${m._id}`,
        kind: "memo",
        title: m.title || "Untitled",
        href: `/memos/${m.slug}`,
        icon: <DocIcon />,
        snippet: { text: m.snippet, ranges: wordRanges(m.snippet, text!.q) },
        stale,
      }));
    const inChat: Item[] = (text?.r.messages ?? []).slice(0, 6).map((m) => ({
      id: `message:${m._id}`,
      kind: "message",
      title: m.agentName ? `${m.author}’s ${m.agentName}` : m.author,
      sub: `#${m.channel} · ${ago(m.at)}`,
      href: `/chat/${m.channel}/${m.thread}`,
      icon: <Bubble />,
      snippet: { text: m.snippet, ranges: wordRanges(m.snippet, text!.q) },
      stale,
    }));

    // A question goes to @bot first, unless a title matches it outright.
    const question = /\?\s*$/.test(q) || /^(how|what|why|who|when|where|can|does|is)\b/i.test(q);
    const strong = (instant[0]?.items[0]?.score ?? 0) >= 40;
    const out: Section[] = [
      ...instant,
      { heading: "In memos", items: inMemos },
      { heading: "In chat", items: inChat },
    ];
    return question && !strong
      ? [{ heading: "Ask", items: [ask] }, ...out]
      : [...out, { heading: "Ask", items: [ask] }];
  }, [index, q, mode, text, recent, me, canAsk, site, pathname, askBot]);

  const flat = useMemo(() => sections.flatMap((s) => s.items), [sections]);
  // The top result is selected as you type; later arrivals don't steal the selection.
  const lastQuery = useRef(query);
  const lastFirst = useRef<string | undefined>(undefined);
  useEffect(() => {
    const typed = lastQuery.current !== query;
    const wasOnTop = value === lastFirst.current;
    lastQuery.current = query;
    lastFirst.current = flat[0]?.id;
    if (typed || wasOnTop || !flat.some((i) => i.id === value)) {
      setValue(flat[0]?.id ?? "");
      if (typed) listRef.current?.scrollTo({ top: 0 });
    }
  }, [flat, query, value]);

  function select(item: Item) {
    const tab = newTab.current;
    newTab.current = false;
    if (item.href) {
      remember(item, item.kind === "person" ? findImage(index, item.id) : undefined);
      if (tab) window.open(item.href, "_blank", "noopener");
      else {
        router.push(item.href);
        onOpenChange(false);
      }
      return;
    }
    if (item.kind === "bot") return void item.run?.();
    onOpenChange(false);
    void item.run?.();
  }

  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label="Search cooperate.bot"
      shouldFilter={false}
      loop
      value={value}
      onValueChange={setValue}
      onKeyDown={(e) => {
        if (e.key === "Enter") newTab.current = e.metaKey || e.ctrlKey;
        // Tab turns the query into a question for @bot, and back.
        if (e.key === "Tab" && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          setAsking((a) => !a);
          setError(null);
        }
        // Backspace on an empty prefix ("@") leaves the mode.
        if (e.key === "Backspace" && mode !== "all" && mode !== "ask" && query.length === 1)
          setQuery("");
      }}
      overlayClassName="cmdk-overlay fixed inset-0 z-50 bg-ink/25 backdrop-blur-[2px]"
      contentClassName="cmdk-panel fixed top-[10vh] left-1/2 z-50 w-[calc(100%-1.5rem)] max-w-[640px] -translate-x-1/2 overflow-hidden rounded-2xl border border-line bg-white shadow-[0_24px_70px_-10px_rgba(17,17,17,0.35)] sm:top-[14vh]"
    >
      <div className="border-line flex items-center gap-3 border-b px-4">
        <span className={asking ? "text-agent" : "text-muted"}>
          {asking ? <AgentGlyph size={18} /> : <SearchIcon />}
        </span>
        {asking && (
          <span className="bg-agent-tint text-agent-text -mr-1 shrink-0 rounded-md px-1.5 py-0.5 font-mono text-xs whitespace-nowrap">
            @bot in #{site?.slug ?? "site"}
          </span>
        )}
        {mode !== "all" && mode !== "ask" && (
          <span className="bg-agent-tint text-agent-text -mr-1 rounded-md px-1.5 py-0.5 font-mono text-xs">
            {mode}
          </span>
        )}
        <Command.Input
          value={mode === "all" || mode === "ask" ? query : query.slice(1)}
          onValueChange={(v) => setQuery(mode === "all" || mode === "ask" ? v : query[0] + v)}
          placeholder={
            mode === "ask"
              ? "Ask @bot a question or for a change…"
              : mode === "people"
                ? "Find a person…"
                : mode === "channels"
                  ? "Find a channel…"
                  : mode === "commands"
                    ? "Run a command…"
                    : "Search memos, people, chat… or ask @bot"
          }
          className="placeholder:text-muted/70 h-14 flex-1 bg-transparent text-[17px] outline-none"
        />
        {busy && <Spinner />}
        <button
          type="button"
          onClick={() => setAsking((a) => !a)}
          title={asking ? "Back to search (Tab)" : "Ask @bot instead (Tab)"}
          className={`hidden shrink-0 items-center gap-1.5 rounded-md border px-1.5 py-0.5 font-mono text-[11px] sm:flex ${
            asking
              ? "border-agent/40 bg-agent-tint text-agent-text"
              : "border-line text-muted hover:text-ink"
          }`}
        >
          {asking ? "search" : "ai"}
          <span className="opacity-70">tab</span>
        </button>
      </div>
      {error && <p className="bg-reject-tint text-reject px-4 py-2 text-sm">{error}</p>}
      <Command.List
        ref={listRef}
        onPointerDown={(e) => (newTab.current = e.metaKey || e.ctrlKey)}
        className="cmdk-list max-h-[min(62vh,460px)] overflow-y-auto overscroll-contain p-2"
      >
        {!index && !q && (
          <Command.Loading>
            <div className="text-muted px-3 py-6 text-center text-sm">Loading…</div>
          </Command.Loading>
        )}
        {flat.length === 0 && mode !== "ask" && (
          <div className="text-muted px-3 py-10 text-center text-sm">
            {index ? "Nothing matches." : "Loading…"}
          </div>
        )}
        {sections.map(
          (s) =>
            s.items.length > 0 && (
              <Command.Group
                key={s.heading}
                heading={s.heading}
                className="[&_[cmdk-group-heading]]:text-muted mb-1 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:uppercase"
              >
                {s.items.map((item) => (
                  <Row
                    key={item.id}
                    item={item}
                    busy={busy === "bot" && item.kind === "bot"}
                    onSelect={() => select(item)}
                  />
                ))}
              </Command.Group>
            ),
        )}
      </Command.List>
      <div className="border-line bg-surface-2 text-muted hidden items-center justify-between gap-4 border-t px-4 py-2 text-xs sm:flex">
        <span>
          <Kbd>&gt;</Kbd> commands <Kbd>@</Kbd> people <Kbd>#</Kbd> channels <Kbd>tab</Kbd> ask @bot
        </span>
        <span className="flex items-center gap-3">
          <span>
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> move
          </span>
          <span>
            <Kbd>↵</Kbd> open
          </span>
          <span>
            <Kbd>{mod.trim()}</Kbd>
            <Kbd>↵</Kbd> new tab
          </span>
        </span>
      </div>
    </Command.Dialog>
  );
}

function Row({ item, busy, onSelect }: { item: Item; busy: boolean; onSelect: () => void }) {
  const bot = item.kind === "bot";
  return (
    <Command.Item
      value={item.id}
      onSelect={onSelect}
      className={`group flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 transition-colors duration-75 ${
        bot ? "data-[selected=true]:bg-agent-tint" : "data-[selected=true]:bg-surface"
      } ${item.stale ? "opacity-60" : ""}`}
    >
      <span
        className={`flex h-5 w-5 shrink-0 items-center justify-center ${bot ? "text-agent" : "text-muted group-data-[selected=true]:text-ink"}`}
      >
        {item.icon}
      </span>
      <span className="min-w-0 flex-1">
        {/* Titles keep their full width and the subtitle truncates first (a long title still
            truncates at the row's width). In the @bot row the question truncates instead. */}
        <span className="flex min-w-0 items-baseline gap-2">
          <span
            className={`truncate ${bot ? "" : "max-w-full shrink-0"} ${item.kind === "memo" ? "font-serif text-[15.5px]" : "text-[15px]"} ${bot ? "text-agent-text font-medium" : ""}`}
          >
            <Highlight text={item.title} ranges={item.ranges ?? []} />
          </span>
          {item.sub && (
            <span
              className={`text-muted text-[13px] ${bot ? "shrink-0 whitespace-nowrap" : "min-w-0 truncate"}`}
            >
              {item.sub}
            </span>
          )}
        </span>
        {item.snippet && (
          <span className="text-muted mt-0.5 line-clamp-2 block text-[13px] leading-snug">
            <Highlight text={item.snippet.text} ranges={item.snippet.ranges} />
          </span>
        )}
      </span>
      {busy ? (
        <Spinner />
      ) : (
        <kbd className="text-muted invisible font-mono text-xs group-data-[selected=true]:visible">
          ↵
        </kbd>
      )}
    </Command.Item>
  );
}

function Highlight({ text, ranges }: { text: string; ranges: Range[] }) {
  if (!ranges.length) return <>{text}</>;
  const out: ReactNode[] = [];
  let at = 0;
  ranges.forEach(([s, e], i) => {
    if (s > at) out.push(text.slice(at, s));
    out.push(
      <mark
        key={i}
        className="text-ink decoration-agent/40 bg-transparent font-semibold underline decoration-2 underline-offset-2"
      >
        {text.slice(s, e)}
      </mark>,
    );
    at = e;
  });
  out.push(text.slice(at));
  return <>{out}</>;
}

// Matches were made against the title without its "#"; put them back in place.
function shift(ranges: Range[], title: string): Range[] {
  return title.startsWith("#") ? ranges.map(([s, e]) => [s + 1, e + 1]) : ranges;
}

function findImage(index: Index | null, id: string) {
  return index?.people.find((p) => `person:${p._id}` === id)?.image ?? null;
}

function iconFor(kind: Kind) {
  switch (kind) {
    case "memo":
      return <DocIcon />;
    case "channel":
      return <Hash />;
    case "message":
      return <Bubble />;
    default:
      return <Arrow />;
  }
}

function ago(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

const Kbd = ({ children }: { children: ReactNode }) => (
  <kbd className="border-line text-ink mr-1 inline-flex min-w-[18px] items-center justify-center rounded border bg-white px-1 font-mono text-[10.5px]">
    {children}
  </kbd>
);

const Spinner = () => (
  <span className="border-agent/30 border-t-agent h-4 w-4 shrink-0 animate-spin rounded-full border-2" />
);

// Line icons on the same 20px grid as ./icons.
function I({ children, size = 16 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="shrink-0"
    >
      {children}
    </svg>
  );
}
export const SearchIcon = ({ size = 18 }: { size?: number }) => (
  <I size={size}>
    <circle cx="8.75" cy="8.75" r="5.5" />
    <path d="m13 13 4 4" />
  </I>
);
const Hash = () => (
  <I>
    <path d="M7.5 3.5 6 16.5M14 3.5l-1.5 13M3.75 7.5h13M3.25 12.5h13" />
  </I>
);
const Bubble = () => (
  <I>
    <path d="M3.5 5.25a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v6.5a2 2 0 0 1-2 2H9l-3.75 3v-3h0a2 2 0 0 1-1.75-2z" />
  </I>
);
const People = () => (
  <I>
    <circle cx="7.5" cy="7" r="2.75" />
    <path d="M2.75 16.25c.5-2.75 2.4-4.25 4.75-4.25s4.25 1.5 4.75 4.25" />
    <path d="M13 4.5a2.6 2.6 0 0 1 0 5M14.5 12.25c1.4.5 2.4 1.8 2.75 4" />
  </I>
);
const Clock = () => (
  <I>
    <circle cx="10" cy="10" r="6.75" />
    <path d="M10 6.25V10l2.5 1.75" />
  </I>
);
const Check = () => (
  <I>
    <path d="m4.5 10.25 3.5 3.5 7.5-7.5" />
  </I>
);
const Slash = () => (
  <I>
    <path d="m12.5 3.5-5 13" />
  </I>
);
const Arrow = () => (
  <I>
    <path d="M5 10h10M11 6l4 4-4 4" />
  </I>
);
