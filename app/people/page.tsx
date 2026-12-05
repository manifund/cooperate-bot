"use client";

import { useQuery } from "convex/react";
import { PersonCard } from "@/components/people/person-card";
import { api } from "@/convex/_generated/api";

export default function People() {
  const people = useQuery(api.profiles.attendees);
  const me = useQuery(api.profiles.me);
  const myId = me?.profile?.status === "accepted" ? me.profile._id : undefined;
  // Your own card first, so you can check and edit it.
  const sorted = people && [
    ...people.filter((p) => p._id === myId),
    ...people.filter((p) => p._id !== myId),
  ];
  return (
    <main className="mx-auto max-w-4xl px-5 py-12">
      <h1 className="text-5xl font-black tracking-[-0.04em]">People</h1>
      <p className="text-muted mt-2">Accepted attendees.</p>
      {people?.length === 0 && (
        <p className="text-muted mt-10">No one yet. The list fills in as RSVPs are accepted.</p>
      )}
      <ul className="mt-8 grid gap-4 sm:grid-cols-2">
        {sorted?.map((p) => (
          <PersonCard key={p._id} p={p} mine={p._id === myId} />
        ))}
      </ul>
    </main>
  );
}
