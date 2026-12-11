"use client";

import type { Editor } from "@tiptap/react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

type Hover = { a: HTMLAnchorElement; href: string; top: number; left: number };

// Hovering a link in an editable memo shows its address with copy, edit and unlink, like
// Notion. Clicking the link itself opens it (the Link extension's openOnClick).
export function LinkHover({
  editor,
  wrapper,
}: {
  editor: Editor;
  wrapper: RefObject<HTMLDivElement | null>;
}) {
  const [hover, setHover] = useState<Hover | null>(null);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const editingRef = useRef(false);
  editingRef.current = editing;

  const cancelHide = () => clearTimeout(hideTimer.current);
  const hideSoon = () => {
    cancelHide();
    if (!editingRef.current) hideTimer.current = setTimeout(() => setHover(null), 250);
  };

  useEffect(() => {
    const dom = editor.view.dom;
    const onOver = (e: MouseEvent) => {
      if (!editor.isEditable || editingRef.current) return;
      const a = (e.target as HTMLElement).closest?.("a[href]");
      if (!(a instanceof HTMLAnchorElement) || !wrapper.current || !isMemoText(a)) return;
      cancelHide();
      // A link that wraps has a box per line; sit under the one the pointer is on.
      const rects = Array.from(a.getClientRects());
      const r = rects.find((b) => e.clientY >= b.top && e.clientY <= b.bottom) ?? rects[0];
      const w = wrapper.current.getBoundingClientRect();
      setCopied(false);
      setHover({
        a,
        href: a.getAttribute("href") ?? "",
        top: r.bottom - w.top + 4,
        left: Math.max(0, Math.min(r.left - w.left, w.width - 320)),
      });
    };
    const onOut = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest?.("a[href]")) hideSoon();
    };
    dom.addEventListener("mouseover", onOver);
    dom.addEventListener("mouseout", onOut);
    return () => {
      dom.removeEventListener("mouseover", onOver);
      dom.removeEventListener("mouseout", onOut);
      cancelHide();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, wrapper]);

  // Typing elsewhere or another person's edit can move or remove the link.
  useEffect(() => {
    const onUpdate = () => {
      if (hover && !hover.a.isConnected) close();
    };
    editor.on("update", onUpdate);
    return () => {
      editor.off("update", onUpdate);
    };
  });

  function close() {
    setHover(null);
    setEditing(false);
  }

  // Selects the whole hovered link so a command applies to all of it.
  function selectLink() {
    if (!hover?.a.isConnected) return null;
    const pos = editor.view.posAtDOM(hover.a, 0);
    return editor.chain().focus().setTextSelection(pos).extendMarkRange("link");
  }

  function save(raw: string) {
    const href = raw.trim();
    const chain = selectLink();
    if (chain) {
      if (!href) chain.unsetLink().run();
      else chain.setLink({ href: normalize(href) }).run();
    }
    close();
  }

  if (!hover) return null;
  return (
    <div
      role="dialog"
      aria-label="Link"
      onMouseEnter={cancelHide}
      onMouseLeave={hideSoon}
      onMouseDown={(e) => {
        // Keep the editor's selection, except when typing in the address field.
        if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
      }}
      className="border-line absolute z-20 flex w-max max-w-[320px] items-center gap-0.5 rounded-xl border bg-white p-1 font-sans text-sm shadow-[0_4px_16px_rgba(17,17,17,0.08)]"
      style={{ top: hover.top, left: hover.left, margin: 0 }}
    >
      {editing ? (
        <form
          className="flex w-[300px] items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            save(new FormData(e.currentTarget).get("href") as string);
          }}
        >
          <input
            name="href"
            defaultValue={hover.href}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                close();
                editor.commands.focus();
              }
            }}
            aria-label="Link address"
            placeholder="Paste a link"
            className="bg-surface-2 border-line focus:border-agent min-w-0 flex-1 rounded-lg border px-2 py-1 outline-none focus-visible:outline-none"
          />
          <button
            type="submit"
            className="text-agent-text hover:bg-agent-tint rounded-lg px-2 py-1 font-medium"
          >
            Save
          </button>
        </form>
      ) : (
        <>
          <a
            href={hover.href}
            target="_blank"
            rel="noopener noreferrer"
            title={hover.href}
            className="text-muted! hover:text-ink! hover:bg-surface flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-1 no-underline!"
          >
            <GlobeIcon />
            <span className="truncate">{display(hover.href)}</span>
          </a>
          <span className="bg-line mx-0.5 h-5 w-px shrink-0" />
          <IconButton
            label={copied ? "Copied" : "Copy link"}
            onClick={() => {
              void navigator.clipboard.writeText(hover.a.href || hover.href);
              setCopied(true);
            }}
          >
            {copied ? <CheckIcon /> : <CopyIcon />}
          </IconButton>
          <IconButton label="Edit link" onClick={() => setEditing(true)}>
            <PencilIcon />
          </IconButton>
          <IconButton
            label="Remove link"
            onClick={() => {
              selectLink()?.unsetLink().run();
              close();
            }}
          >
            <UnlinkIcon />
          </IconButton>
        </>
      )}
    </div>
  );
}

// Links in the memo's own text, not ones inside a widget like the schedule.
export function isMemoText(a: Element) {
  return !a.closest('[contenteditable="false"]');
}

function normalize(href: string) {
  return /^(https?:\/\/|mailto:|\/(?!\/)|#)/i.test(href) ? href : `https://${href}`;
}

// "https://www.example.com/a/" reads as "example.com/a".
function display(href: string) {
  return href.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "") || href;
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="text-muted hover:text-ink hover:bg-surface flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
    >
      {children}
    </button>
  );
}

function Glyph({ children }: { children: ReactNode }) {
  return (
    <svg
      width={15}
      height={15}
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

const GlobeIcon = () => (
  <Glyph>
    <circle cx="10" cy="10" r="7.25" />
    <path d="M2.75 10h14.5M10 2.75c2 2 3 4.4 3 7.25s-1 5.25-3 7.25c-2-2-3-4.4-3-7.25s1-5.25 3-7.25z" />
  </Glyph>
);

const CopyIcon = () => (
  <Glyph>
    <rect x="7" y="7" width="9.5" height="9.5" rx="2" />
    <path d="M13 7V5.5a2 2 0 0 0-2-2H5.5a2 2 0 0 0-2 2V11a2 2 0 0 0 2 2H7" />
  </Glyph>
);

const CheckIcon = () => (
  <Glyph>
    <path d="M4.5 10.5l3.5 3.5 7.5-8" />
  </Glyph>
);

const PencilIcon = () => (
  <Glyph>
    <path d="M12.75 4.25l3 3L7.5 15.5H4.5v-3z" />
  </Glyph>
);

// A link with a slash through it.
const UnlinkIcon = () => (
  <Glyph>
    <path d="M8.5 11.5a3.25 3.25 0 0 0 4.6 0l2.3-2.3a3.25 3.25 0 0 0-4.6-4.6l-.6.6M11.5 8.5a3.25 3.25 0 0 0-4.6 0l-2.3 2.3a3.25 3.25 0 0 0 4.6 4.6l.6-.6" />
    <path d="M3.5 3.5l13 13" />
  </Glyph>
);
