"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { authClient } from "@/lib/auth-client";
import { Logo } from "./logo";

const NAV = [
  { href: "/memos", label: "Memos" },
  { href: "/chat", label: "Chat" },
  { href: "/people", label: "People" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const me = useQuery(api.profiles.me);
  return (
    <header className="border-b border-mist bg-sky/90 backdrop-blur sticky top-0 z-30">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:gap-6 sm:px-5">
        <Link href="/" className="flex items-center gap-2 no-underline">
          <Logo size={30} />
          <span className="hidden text-lg font-semibold tracking-tight [font-stretch:90%] sm:inline">
            cooperate.bot
          </span>
        </Link>
        <nav className="flex items-center gap-1 text-[15px]">
          {NAV.map((n) => {
            const active = pathname.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                className={`rounded-full px-3 py-1.5 no-underline ${
                  active
                    ? "bg-canopy text-sky"
                    : "text-canopy-soft hover:bg-mist hover:text-canopy"
                }`}
              >
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-3 text-[15px]">
          {me?.isAdmin && (
            <Link href="/admin" className="text-canopy-soft">
              RSVPs
            </Link>
          )}
          {me ? (
            <>
              <span className="hidden text-canopy-soft sm:inline">
                {me.profile?.name ?? me.email}
              </span>
              <button
                onClick={() => authClient.signOut()}
                className="rounded-full border border-mist px-3 py-1.5 hover:bg-mist"
              >
                Sign out
              </button>
            </>
          ) : me === null ? (
            <Link
              href={`/sign-in?next=${encodeURIComponent(pathname)}`}
              className="rounded-full border border-canopy px-3 py-1.5 no-underline hover:bg-canopy hover:text-sky"
            >
              Sign in
            </Link>
          ) : null}
        </div>
      </div>
    </header>
  );
}
