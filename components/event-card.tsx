"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { event } from "@/lib/event";

// Memo 00's facts card: date, place, size, and the way in.
export function EventCard() {
  const me = useQuery(api.profiles.me);
  const status = me?.profile?.status;
  return (
    <div className="bg-agent rounded-2xl p-6 text-white">
      <p className="mb-3.5 font-mono text-[13px]">MEMO 00 · THE EVENT</p>
      <p className="text-[30px] leading-none font-black">
        {event.date}
        <br />
        {event.time}
      </p>
      <p className="mt-3 leading-snug">
        {event.venue}, {event.address}
        <br />
        {event.size}
      </p>
      <Link
        href="/rsvp"
        className="text-ink hover:text-agent mt-5 block rounded-lg bg-white p-3 text-center font-bold no-underline"
      >
        {status === "accepted"
          ? "You’re going"
          : status === "requested"
            ? "Invite requested"
            : "Request invite"}
      </Link>
    </div>
  );
}
