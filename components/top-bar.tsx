"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { authClient } from "@/lib/auth-client";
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
  const claimOrganizer = useMutation(api.profiles.claimOrganizer);
  const needsClaim = !!me?.isAdmin && status !== "accepted";
  useEffect(() => {
    if (needsClaim) void claimOrganizer();
  }, [needsClaim, claimOrganizer]);
  return (
    <header className="border-line border-b">
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
        <Link
          href="/"
          className="hover:text-ink flex items-center gap-2.5 text-lg font-bold no-underline"
        >
          <Logo />
          cooperate.bot
        </Link>
        <nav
          aria-label="Primary"
          className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[15px] font-medium"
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
          {me && (
            <button onClick={() => authClient.signOut()} className="text-muted hover:text-agent">
              Sign out
            </button>
          )}
          {status !== "accepted" && (
            <Link
              href="/rsvp"
              className="bg-ink hover:bg-agent rounded-lg px-[18px] py-[11px] font-bold text-white no-underline hover:text-white"
            >
              RSVP
            </Link>
          )}
          {me === null && (
            <Link href={`/sign-in?next=${encodeURIComponent(pathname)}`} className="no-underline">
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
