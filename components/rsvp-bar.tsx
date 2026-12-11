"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { calendarUrl, event } from "@/lib/event";

// The slim bar under the top bar once someone has RSVP'd. Chat needs the room, and memos
// have their own header bar, so both skip it.
export function RsvpBar() {
  const me = useQuery(api.profiles.me);
  const pathname = usePathname();
  const p = me?.profile;
  const status = p?.status;
  if (status !== "accepted" && status !== "requested") return null;
  if (["/chat", "/rsvp", "/memos"].some((p) => pathname.startsWith(p))) return null;
  // Invitees are accepted on sign-in but haven't said whether they're coming.
  const attending = p?.attending ?? (p?.invited ? undefined : "yes");
  const label =
    attending === "yes"
      ? "You’re going"
      : attending === "maybe"
        ? "You’re a maybe"
        : attending === "no"
          ? "You can’t make it"
          : "You’re invited";
  return (
    <div className="border-line bg-agent-tint border-b">
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-x-6 gap-y-1 px-5 py-2.5 text-[15px] sm:px-8">
        {status === "accepted" ? (
          <>
            <span className="text-agent-text font-bold">{label}</span>
            <span>
              {event.date} · {event.time} · {event.venue}, {event.address}
            </span>
            <span className="ml-auto flex gap-5">
              <a
                href={calendarUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="underline"
              >
                Add to calendar
              </a>
              <Link href="/rsvp" className={attending ? "underline" : "font-bold underline"}>
                {attending ? "Change RSVP" : "RSVP yes / maybe / no"}
              </Link>
            </span>
          </>
        ) : (
          <>
            <span className="text-agent-text font-bold">Invite requested</span>
            <span className="text-muted">
              An organizer will confirm by email. You can read and browse everything meanwhile.
            </span>
            <Link href="/rsvp" className="ml-auto underline">
              Edit request
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
