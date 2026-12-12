"use client";

import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";

// Slack-style reactions, shared by chat messages and memos (components/memo/reactions.tsx).

const EMOJI = [
  "👍", "👎", "❤️", "😂", "🎉", "🙏", "👀", "🔥",
  "💯", "✅", "❌", "🤔", "😮", "😢", "😍", "🙌",
  "👏", "🚀", "💡", "🤝", "🤖", "🧠", "⚖️", "📈",
  "📉", "💰", "🎯", "⭐", "😅", "🙃", "😬", "🤯",
  "🥳", "🫡", "👋", "☕", "➕", "❓", "‼️", "📌",
  "✍️", "🗳️", "🎲", "🧩", "🌱", "🏆", "💀", "🫠",
]; // prettier-ignore

const PICTO = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;
const EMOJI_ONLY =
  /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|[‍️⃣#*0-9])+$/u;
// Mirrors convex/lib/reacts.ts#isEmoji.
export const isEmoji = (s: string) =>
  s.length > 0 && s.length <= 32 && EMOJI_ONLY.test(s) && PICTO.test(s);

const RECENT_KEY = "recentEmoji";
function recentEmoji(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((e) => typeof e === "string").slice(0, 8) : [];
  } catch {
    return [];
  }
}
function rememberEmoji(e: string) {
  if (!isEmoji(e)) return;
  try {
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify([e, ...recentEmoji().filter((x) => x !== e)].slice(0, 8)),
    );
  } catch {}
}

export type Named = readonly { kind: string; label: string }[];

// A popover of emoji (and, on memos, named reacts) by the button that opened it.
export function EmojiPicker({
  anchor,
  named,
  onPick,
  onClose,
}: {
  anchor: DOMRect;
  named?: Named;
  onPick: (key: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [typed, setTyped] = useState("");
  const [recent] = useState(recentEmoji);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const below = anchor.bottom + 6;
    const top = below + height < window.innerHeight - 8 ? below : anchor.top - 6 - height;
    const left = Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8));
    setPos({ top: Math.max(8, top), left });
  }, [anchor]);

  useEffect(() => {
    const outside = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("scroll", outside, true);
    window.addEventListener("resize", onClose);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("scroll", outside, true);
      window.removeEventListener("resize", onClose);
      document.removeEventListener("keydown", key);
    };
  }, [onClose]);

  const pick = (key: string) => {
    rememberEmoji(key);
    onPick(key);
    onClose();
  };
  const cell =
    "hover:bg-surface flex h-8 w-8 items-center justify-center rounded-lg text-[19px] leading-none";

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label="Add a reaction"
      onClick={(e) => e.stopPropagation()}
      style={pos ?? { top: anchor.bottom + 6, left: anchor.left, visibility: "hidden" }}
      className="border-line fixed z-50 w-[296px] rounded-xl border bg-white p-2 font-sans shadow-[0_8px_30px_rgba(0,0,0,0.14)]"
    >
      {named && named.length > 0 && (
        <div className="border-line mb-2 flex flex-wrap gap-1.5 border-b pb-2">
          {named.map((r) => (
            <button
              key={r.kind}
              type="button"
              onClick={() => pick(r.kind)}
              className="border-line text-ink hover:border-agent rounded-full border px-2.5 py-0.5 text-xs"
            >
              {r.label}
            </button>
          ))}
        </div>
      )}
      {recent.length > 0 && (
        <>
          <p className="text-muted px-1 pb-1 text-[11px] font-medium">Recent</p>
          <div className="border-line mb-1.5 grid grid-cols-8 border-b pb-1.5">
            {recent.map((e) => (
              <button key={e} type="button" onClick={() => pick(e)} className={cell}>
                {e}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="grid grid-cols-8">
        {EMOJI.map((e) => (
          <button key={e} type="button" onClick={() => pick(e)} className={cell} aria-label={e}>
            {e}
          </button>
        ))}
      </div>
      <form
        className="mt-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (isEmoji(typed.trim())) pick(typed.trim());
        }}
      >
        <input
          value={typed}
          onChange={(e) => {
            const v = e.target.value.trim();
            setTyped(e.target.value);
            // Pasting or picking from the system emoji keyboard reacts right away.
            if (isEmoji(v) && v !== typed.trim()) pick(v);
          }}
          placeholder="Or paste any emoji"
          aria-label="Any emoji"
          className="border-line focus:border-agent w-full rounded-lg border px-2.5 py-1.5 text-sm outline-none"
        />
      </form>
    </div>,
    document.body,
  );
}

export type ReactionItem = { key: string; profileId: string; name: string };

// The reactions people have left, as chips, plus a button to add one. Renders a fragment:
// put it in a flex-wrap row.
export function ReactionChips({
  reactions,
  myProfileId,
  canReact,
  onToggle,
  labelFor,
  named,
  size = "sm",
  addButton = true,
}: {
  reactions: ReactionItem[];
  myProfileId?: string;
  canReact: boolean;
  onToggle: (key: string) => void;
  labelFor?: (key: string) => string | undefined;
  named?: Named;
  size?: "sm" | "lg";
  addButton?: boolean;
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  // Who reacted, shown on long-press (phones have no hover) or on tap when you can't react.
  const [shown, setShown] = useState<{ key: string; rect: DOMRect } | null>(null);
  const press = useRef<{ timer?: ReturnType<typeof setTimeout>; fired: boolean }>({
    fired: false,
  });
  const groups = new Map<string, ReactionItem[]>();
  for (const r of reactions) groups.set(r.key, [...(groups.get(r.key) ?? []), r]);
  const lg = size === "lg";
  const base = lg
    ? "border-[1.5px] px-3 py-1.5 text-sm min-h-[38px]"
    : "border px-2 py-0.5 text-xs min-h-[26px]";
  return (
    <>
      {[...groups].map(([key, who]) => {
        const mine = who.some((r) => r.profileId === myProfileId);
        const label = labelFor?.(key);
        return (
          <button
            key={key}
            type="button"
            aria-disabled={!canReact}
            aria-pressed={mine}
            aria-label={`${label ?? key} ${who.length}`}
            title={`${who.map((r) => r.name).join(", ")} reacted ${label ?? key}`}
            onPointerDown={(e) => {
              if (e.pointerType === "mouse") return;
              const el = e.currentTarget;
              press.current.fired = false;
              clearTimeout(press.current.timer);
              press.current.timer = setTimeout(() => {
                press.current.fired = true;
                setShown({ key, rect: el.getBoundingClientRect() });
              }, 450);
            }}
            onPointerUp={() => clearTimeout(press.current.timer)}
            onPointerLeave={() => clearTimeout(press.current.timer)}
            onPointerCancel={() => clearTimeout(press.current.timer)}
            onContextMenu={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              if (press.current.fired) {
                press.current.fired = false;
                return;
              }
              if (canReact) onToggle(key);
              else setShown({ key, rect: e.currentTarget.getBoundingClientRect() });
            }}
            className={`inline-flex items-center gap-1 rounded-full font-sans select-none [-webkit-touch-callout:none] ${base} ${
              mine
                ? "border-agent bg-agent-tint text-agent-text"
                : `border-line text-ink bg-white ${canReact ? "hover:border-agent" : "cursor-default"}`
            }`}
          >
            {label ?? (
              <span className={lg ? "text-base leading-none" : "text-sm leading-none"}>{key}</span>
            )}
            <span className="tabular-nums opacity-70">{who.length}</span>
          </button>
        );
      })}
      {canReact && addButton && (
        <AddReactionButton
          size={size}
          open={!!anchor}
          onOpen={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
        />
      )}
      {anchor && (
        <EmojiPicker
          anchor={anchor}
          named={named}
          onPick={onToggle}
          onClose={() => setAnchor(null)}
        />
      )}
      {shown && groups.has(shown.key) && (
        <WhoReacted
          anchor={shown.rect}
          names={groups.get(shown.key)!.map((r) => r.name)}
          what={labelFor?.(shown.key) ?? shown.key}
          onClose={() => setShown(null)}
        />
      )}
    </>
  );
}

// A small popover over a reaction chip naming who left it.
function WhoReacted({
  anchor,
  names,
  what,
  onClose,
}: {
  anchor: DOMRect;
  names: string[];
  what: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const above = anchor.top - 6 - height;
    const top = above > 8 ? above : anchor.bottom + 6;
    const left = Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8));
    setPos({ top, left });
  }, [anchor]);

  useEffect(() => {
    const close = () => onClose();
    // Skip the click that ends the long-press, then close on the next tap anywhere.
    const t = setTimeout(() => document.addEventListener("pointerdown", close, true), 0);
    document.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      clearTimeout(t);
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      style={pos ?? { top: anchor.top, left: anchor.left, visibility: "hidden" }}
      className="bg-ink fixed z-50 max-w-[260px] rounded-lg px-2.5 py-1.5 font-sans text-xs text-white shadow-[0_8px_30px_rgba(0,0,0,0.14)]"
    >
      {names.join(", ")} reacted {what}
    </div>,
    document.body,
  );
}

export function AddReactionButton({
  size = "sm",
  open,
  onOpen,
}: {
  size?: "sm" | "lg";
  open: boolean;
  onOpen: (e: MouseEvent<HTMLButtonElement>) => void;
}) {
  const lg = size === "lg";
  return (
    <button
      type="button"
      title="Add a reaction"
      aria-label="Add a reaction"
      aria-expanded={open}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(e);
      }}
      className={`border-line text-muted hover:text-ink hover:border-agent aria-expanded:border-agent inline-flex items-center justify-center rounded-full bg-white ${
        lg ? "min-h-[38px] border-[1.5px] px-3" : "min-h-[26px] border px-2"
      }`}
    >
      <SmileyPlus size={lg ? 18 : 15} />
    </button>
  );
}

export function SmileyPlus({ size = 16 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      aria-hidden
    >
      <path d="M16.8 9.2A7 7 0 1 1 10.8 3.05" />
      <path d="M7.2 11.8a3.4 3.4 0 0 0 5.6 0M7.5 8h.01M12.5 8h.01M16 1.8v4.4M13.8 4h4.4" />
    </svg>
  );
}
