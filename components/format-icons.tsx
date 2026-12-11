// Formatting toolbar buttons and icons shared by the chat composer and the memo editor.
import type { ReactNode } from "react";

export function ToolButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="text-muted hover:text-ink hover:bg-surface aria-pressed:bg-surface aria-pressed:text-ink flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm"
    >
      {children}
    </button>
  );
}

export const BoldIcon = () => <span className="leading-none font-bold">B</span>;

// Drawn rather than typed, so it sits centered like the other glyphs.
export const ItalicIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
    <path
      d="M7 3h5M4 13h5M9.5 3l-3 10"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
  </svg>
);

export const StrikeIcon = () => <span className="leading-none line-through">S</span>;

export const HeadingIcon = () => <span className="leading-none font-bold">H</span>;

export const LinkIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
    <path
      d="M6.75 9.25a2.75 2.75 0 0 0 3.9 0l2-2a2.75 2.75 0 0 0-3.9-3.9l-.5.5M9.25 6.75a2.75 2.75 0 0 0-3.9 0l-2 2a2.75 2.75 0 0 0 3.9 3.9l.5-.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
  </svg>
);

export const BulletListIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
    <circle cx="3" cy="4" r="1.1" fill="currentColor" />
    <circle cx="3" cy="8" r="1.1" fill="currentColor" />
    <circle cx="3" cy="12" r="1.1" fill="currentColor" />
    <path d="M6 4h8M6 8h8M6 12h8" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

export const NumberedListIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
    <text x="0.5" y="6" fontSize="5.5" fontFamily="inherit" fill="currentColor">
      1
    </text>
    <text x="0.5" y="13.5" fontSize="5.5" fontFamily="inherit" fill="currentColor">
      2
    </text>
    <path d="M6 4h8M6 11.5h8" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

export const QuoteIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
    <path d="M3 3v10" stroke="currentColor" strokeWidth="2" />
    <path d="M6.5 5h7M6.5 8h7M6.5 11h5" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

export const CodeIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
    <path
      d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const ImageIcon = () => (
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
);
