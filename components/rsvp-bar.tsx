"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { calendarUrl, event } from "@/lib/event";

// The slim bar under the top bar once someone has RSVP'd. Chat needs the room, so it skips it.
export function RsvpBar() {
  const me = useQuery(api.profiles.me);
  const pathname = usePathname();
  const status = me?.profile?.status;
  if (status !== "accepted" && status !== "requested") return null;
  if (pathname.startsWith("/chat")) return null;
  return (
    <div className="border-line bg-agent-tint border-b">
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-x-6 gap-y-1 px-5 py-2.5 text-[15px] sm:px-8">
        {status === "accepted" ? (
          <>
            <span className="text-agent-text font-bold">You’re going</span>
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
              <Link href="/rsvp" className="underline">
                Change RSVP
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
