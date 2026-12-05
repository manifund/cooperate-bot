"use client";

import { useQuery } from "convex/react";
import { PersonCard } from "@/components/people/person-card";
import { api } from "@/convex/_generated/api";

export default function People() {
  const people = useQuery(api.profiles.people);
  const invited = useQuery(api.invites.publicList);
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
      <p className="text-muted mt-2">Who’s coming, and who we’ve invited.</p>

      <h2 className="mt-10 text-2xl font-black tracking-[-0.02em]">
        Coming{people?.length ? ` (${people.length})` : ""}
      </h2>
      {people?.length === 0 && (
        <p className="text-muted mt-4">No one yet. The list fills in as people RSVP.</p>
      )}
      <ul className="mt-4 grid gap-4 sm:grid-cols-2">
        {sorted?.map((p) => (
          <PersonCard key={p._id} p={p} mine={p._id === myId} maybe={p.attending === "maybe"} />
        ))}
      </ul>

      {!!invited?.length && (
        <>
          <h2 className="mt-14 text-2xl font-black tracking-[-0.02em]">Invited</h2>
          <p className="text-muted mt-1">
            People we’ve invited who haven’t RSVP’d yet, so not confirmed.
          </p>
          <ul className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {invited.map((i) => (
              <li key={i._id} className="border-line border-b pb-3">
                <span className="font-semibold">{i.name}</span>
                {i.relevance && <span className="text-muted"> · {i.relevance}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
