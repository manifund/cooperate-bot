"use client";

import { useQuery } from "convex/react";
import { Avatar } from "@/components/avatar";
import { api } from "@/convex/_generated/api";

export default function People() {
  const people = useQuery(api.profiles.people);
  const invited = useQuery(api.invites.publicList);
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
        {people?.map((p) => (
          <li
            key={p._id}
            id={p._id}
            className="border-line target:border-agent flex gap-4 rounded-2xl border-[1.5px] bg-white p-5"
          >
            <Avatar name={p.name} image={p.image} size={48} />
            <div className="min-w-0">
              <p className="text-lg font-semibold">
                {p.name}
                {p.attending === "maybe" && (
                  <span className="bg-surface text-muted ml-2 rounded-full px-2 py-0.5 align-middle text-xs font-medium">
                    maybe
                  </span>
                )}
              </p>
              {p.affiliation && <p className="text-muted">{p.affiliation}</p>}
              {p.bio && <p className="mt-2 font-serif">{p.bio}</p>}
              {p.url && (
                <a
                  href={p.url}
                  className="text-agent-text mt-2 block truncate text-sm underline"
                  rel="noopener noreferrer"
                >
                  {p.url.replace(/^https?:\/\//, "")}
                </a>
              )}
            </div>
          </li>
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
