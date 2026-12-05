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
    <main className="mx-auto max-w-5xl px-5 py-12">
      <h1 className="text-5xl font-black tracking-[-0.04em]">People</h1>

      <Heading count={people?.length}>Coming</Heading>
      {people?.length === 0 && <p className="text-muted mt-4">No one yet.</p>}
      <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {sorted?.map((p) => (
          <PersonCard key={p._id} p={p} mine={p._id === myId} maybe={p.attending === "maybe"} />
        ))}
      </ul>

      {!!invited?.length && (
        <>
          <Heading count={invited.length}>Invited</Heading>
          <ul className="mt-5 grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
            {invited.map((i) => (
              <li key={i._id} className="flex gap-3">
                <Pending name={i.name} />
                <div className="min-w-0 pt-px">
                  <p className="text-[15px] leading-5 font-semibold">{i.name}</p>
                  {i.relevance && (
                    <p className="text-muted mt-0.5 text-sm leading-5">{i.relevance}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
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

// An invitee who hasn't answered: a dashed outline where their avatar will be.
function Pending({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      aria-hidden="true"
      className="text-muted border-muted/50 flex size-9 shrink-0 items-center justify-center rounded-full border-[1.5px] border-dashed text-xs font-semibold"
    >
      {initials}
    </span>
  );
}
