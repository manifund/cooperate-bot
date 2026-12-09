"use client";

import { useQuery } from "convex/react";
import { PersonCard } from "@/components/people/person-card";
import { api } from "@/convex/_generated/api";

export default function People() {
  const people = useQuery(api.profiles.people);
  const me = useQuery(api.profiles.me);
  const myId = me?.profile?.status === "accepted" ? me.profile._id : undefined;
  // Your own card first, so you can check and edit it.
  const sorted = people && [
    ...people.filter((p) => p._id === myId),
    ...people.filter((p) => p._id !== myId),
  ];
  return (
    <main className="mx-auto max-w-5xl px-5 py-12">
      <h1 className="text-5xl font-black tracking-[-0.04em]">People</h1>

      <Heading count={people?.length}>Coming</Heading>
      {people?.length === 0 && <p className="text-muted mt-4">No one yet.</p>}
      {/* Columns, not a grid: bios run from nothing to a paragraph, and rows would leave holes. */}
      <ul className="mt-6 gap-4 sm:columns-2 lg:columns-3">
        {sorted?.map((p) => (
          <PersonCard key={p._id} p={p} mine={p._id === myId} maybe={p.attending === "maybe"} />
        ))}
      </ul>
    </main>
  );
}

function Heading({ count, children }: { count?: number; children: React.ReactNode }) {
  return (
    <h2 className="border-ink mt-14 flex items-baseline gap-2 border-b-[1.5px] pb-2 text-2xl font-black tracking-[-0.02em] first-of-type:mt-10">
      {children}
      {!!count && <span className="text-muted text-base font-semibold tabular-nums">{count}</span>}
    </h2>
  );
}
