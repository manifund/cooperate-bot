"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { calendarUrl, event } from "@/lib/event";

// The slim bar under the top bar once someone has RSVP'd.
export function RsvpBar() {
  const me = useQuery(api.profiles.me);
  const status = me?.profile?.status;
  if (status !== "accepted" && status !== "requested") return null;
  return (
    <div className="border-b border-line bg-agent-tint">
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-x-6 gap-y-1 px-5 py-2.5 text-[15px] sm:px-8">
        {status === "accepted" ? (
          <>
            <span className="font-bold text-agent-text">You’re going</span>
            <span>
              {event.date} · {event.time} · {event.venue}, {event.address}
            </span>
            <span className="ml-auto flex gap-5">
              <a href={calendarUrl()} target="_blank" rel="noopener noreferrer" className="underline">
                Add to calendar
              </a>
              <Link href="/rsvp" className="underline">
                Change RSVP
              </Link>
            </span>
          </>
        ) : (
          <>
            <span className="font-bold text-agent-text">Invite requested</span>
            <span className="text-muted">An organizer will confirm by email. You can read and browse everything meanwhile.</span>
            <Link href="/rsvp" className="ml-auto underline">
              Edit request
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
