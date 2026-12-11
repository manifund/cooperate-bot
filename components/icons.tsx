// Small line icons, drawn on a 20px grid with a 1.6 stroke so they sit with Geist.
import type { ReactNode } from "react";

function Icon({ size = 16, children }: { size?: number; children: ReactNode }) {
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

type P = { size?: number };

export const DocIcon = (p: P) => (
  <Icon {...p}>
    <path d="M5 2.75h6.5L15 6.25v11H5z" />
    <path d="M11.25 2.75v3.75H15M7.75 10h4.5M7.75 13h4.5" />
  </Icon>
);

export const StubIcon = (p: P) => (
  <Icon {...p}>
    <path d="M5 2.75h6.5L15 6.25v11H5z" strokeDasharray="2.2 2.2" />
    <path d="M10 8.5v5M7.5 11h5" />
  </Icon>
);

export const HomeIcon = (p: P) => (
  <Icon {...p}>
    <path d="M3.25 9 10 3.25 16.75 9" />
    <path d="M5.25 7.5v9.25h9.5V7.5M8.5 16.75v-4.5h3v4.5" />
  </Icon>
);

export const MirrorIcon = (p: P) => (
  <Icon {...p}>
    <path d="M8.25 11.75 16 4M11.5 4H16v4.5" />
    <path d="M14.25 11.5v4.75H3.75V5.75H8.5" />
  </Icon>
);

export const CommentIcon = (p: P) => (
  <Icon {...p}>
    <path d="M3.5 4.75h13v8.5H9l-3.5 3v-3h-2z" />
  </Icon>
);

export const WordsIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4 5.5h12M4 10h12M4 14.5h7.5" />
  </Icon>
);

export const PlusIcon = (p: P) => (
  <Icon {...p}>
    <path d="M10 4.5v11M4.5 10h11" />
  </Icon>
);

export const PersonPlusIcon = (p: P) => (
  <Icon {...p}>
    <circle cx="8" cy="7" r="3" />
    <path d="M2.75 16.5c.6-2.6 2.6-4 5.25-4s4.65 1.4 5.25 4M15.5 6v5M13 8.5h5" />
  </Icon>
);

export const BellIcon = (p: P) => (
  <Icon {...p}>
    <path d="M5 13.5V9a5 5 0 0 1 10 0v4.5l1.25 1.75H3.75zM8.25 17.25a1.9 1.9 0 0 0 3.5 0" />
  </Icon>
);

export const CheckIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4.5 10.5l3.5 3.5 7.5-8" />
  </Icon>
);
