"use client";

import { useQuery } from "convex/react";
import { Avatar } from "@/components/avatar";
import { api } from "@/convex/_generated/api";

export default function People() {
  const people = useQuery(api.profiles.attendees);
  return (
    <main className="mx-auto max-w-4xl px-5 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">People</h1>
      <p className="mt-2 text-canopy-soft">Accepted attendees.</p>
      {people?.length === 0 && (
        <p className="mt-10 text-canopy-soft">
          No one yet. The list fills in as RSVPs are accepted.
        </p>
      )}
      <ul className="mt-8 grid gap-4 sm:grid-cols-2">
        {people?.map((p) => (
          <li
            key={p._id}
            id={p._id}
            className="flex gap-4 rounded-2xl border border-mist bg-paper p-5 target:border-sun"
          >
            <Avatar name={p.name} image={p.image} size={48} />
            <div className="min-w-0">
              <p className="text-lg font-semibold">{p.name}</p>
              {p.affiliation && (
                <p className="text-canopy-soft">{p.affiliation}</p>
              )}
              {p.bio && <p className="mt-2 font-serif">{p.bio}</p>}
              {p.url && (
                <a
                  href={p.url}
                  className="mt-2 block truncate text-sm text-leaf underline"
                  rel="noopener noreferrer"
                >
                  {p.url.replace(/^https?:\/\//, "")}
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
