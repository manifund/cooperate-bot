"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { authClient } from "@/lib/auth-client";
import { openPalette, SearchIcon, useModKey } from "./command-palette";
import { Logo } from "./logo";

const NAV = [
  { href: "/memos", label: "Memos" },
  { href: "/schedule", label: "Schedule" },
  { href: "/people", label: "People" },
  { href: "/chat", label: "Chat" },
];

export function TopBar() {
  const pathname = usePathname();
  const me = useQuery(api.profiles.me);
  const status = me?.profile?.status;
  const mod = useModKey();
  // Organizers and invitees are accepted as soon as they sign in (profiles.claim).
  const claim = useMutation(api.profiles.claim);
  const needsClaim =
    !!me &&
    ((me.isAdmin && status !== "accepted") ||
      (!!me.invite && (!me.profile || status === "requested")));
  useEffect(() => {
    if (needsClaim) void claim();
  }, [needsClaim, claim]);
  const answered = status === "accepted" && (!!me?.profile?.attending || !me?.profile?.invited);
  return (
    <header className="border-line border-b">
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3 sm:px-8 sm:py-3.5">
        <Link
          href="/"
          className="hover:text-ink order-1 flex items-center gap-2.5 text-lg font-bold no-underline"
        >
          <Logo />
          cooperate.bot
        </Link>
        {/* On phones the links get their own scrolling row under the logo and RSVP. */}
        <nav
          aria-label="Primary"
          className="order-3 -mx-5 flex w-[calc(100%+2.5rem)] [scrollbar-width:none] items-center gap-x-5 overflow-x-auto px-5 text-[15px] font-medium whitespace-nowrap sm:order-2 sm:mx-0 sm:ml-auto sm:w-auto sm:flex-wrap sm:px-0"
        >
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={pathname.startsWith(n.href) ? "page" : undefined}
              className="no-underline aria-[current=page]:underline aria-[current=page]:decoration-2"
            >
              {n.label}
            </Link>
          ))}
          <Link href="/agents" className="font-mono text-sm no-underline">
            /agents
          </Link>
          {me?.isAdmin && (
            <Link href="/admin" className="no-underline">
              RSVPs
            </Link>
          )}
          {me?.isAdmin && (
            <Link href="/crm" className="no-underline">
              CRM
            </Link>
          )}
          {me && (
            <button onClick={() => authClient.signOut()} className="text-muted hover:text-agent">
              Sign out
            </button>
          )}
        </nav>
        <div className="order-2 flex items-center gap-x-5 text-[15px] font-medium whitespace-nowrap sm:order-3">
          <button
            type="button"
            onClick={openPalette}
            aria-label="Search"
            title={`Search (${mod.trim()}K)`}
            className="border-line text-muted hover:border-ink hover:text-ink flex items-center gap-2 rounded-lg border px-2.5 py-2 text-sm transition-colors sm:py-1.5"
          >
            <SearchIcon size={16} />
            <span className="hidden lg:inline">Search</span>
            <kbd className="bg-surface-2 hidden rounded px-1.5 font-mono text-[11px] sm:inline">
              {mod}K
            </kbd>
          </button>
          {!answered && (
            <Link
              href="/rsvp"
              className="bg-ink hover:bg-agent rounded-lg px-3.5 py-2 font-bold text-white no-underline hover:text-white sm:px-[18px] sm:py-[11px]"
            >
              RSVP
            </Link>
          )}
          {/* Also while sign-in loads, so cached pages match what signed-out readers end up with. */}
          {!me && (
            <Link href={`/sign-in?next=${encodeURIComponent(pathname)}`} className="no-underline">
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
