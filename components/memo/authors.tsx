"use client";

import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useState } from "react";
import { Avatar } from "@/components/avatar";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

type Person = { _id: Id<"profiles">; name: string; image?: string };

// The names in a memo's byline: "Austin Chen and Mark Keavney", each with their face.
export function AuthorNames({ authors }: { authors: Person[] }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5">
      {authors.map((a, i) => (
        <span key={a._id} className="inline-flex items-center gap-1.5">
          <Avatar name={a.name} image={a.image} size={20} />
          {a.name}
          {i < authors.length - 2 ? "," : i === authors.length - 2 ? " and" : ""}
        </span>
      ))}
    </span>
  );
}

// "Claim it" on a memo no person holds yet.
export function ClaimMemo({ id }: { id: Id<"memos"> }) {
  const claim = useMutation(api.memos.claim);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        onClick={() =>
          claim({ id }).catch((e) =>
            setError(e instanceof ConvexError ? String(e.data) : "Couldn't claim it. Try again."),
          )
        }
        className="text-ink underline"
      >
        Claim it
      </button>
      {error && <span className="text-reject">{error}</span>}
    </>
  );
}

// Organizers assign a memo to anyone; an author adds co-authors or takes themselves off.
export function AuthorsEditor({
  id,
  authors,
  myProfileId,
  isAdmin,
  onDone,
}: {
  id: Id<"memos">;
  authors: Person[];
  myProfileId?: Id<"profiles">;
  isAdmin: boolean;
  onDone: () => void;
}) {
  const people = useQuery(api.profiles.attendees);
  const setAuthors = useMutation(api.memos.setAuthors);
  const [error, setError] = useState<string | null>(null);
  const ids = authors.map((a) => a._id);

  async function save(next: Id<"profiles">[]) {
    setError(null);
    try {
      await setAuthors({ id, authorIds: next });
      if (!next.includes(myProfileId!) && !isAdmin) onDone();
    } catch (e) {
      setError(e instanceof ConvexError ? String(e.data) : "Couldn't save. Try again.");
    }
  }

  const others = (people ?? []).filter((p) => !ids.includes(p._id));
  return (
    <div className="border-line mt-3 rounded-lg border-[1.5px] p-3">
      <p className="text-muted mb-2 font-mono text-xs tracking-[0.06em] uppercase">Authors</p>
      <ul className="flex flex-wrap gap-2">
        {authors.map((a) => (
          <li
            key={a._id}
            className="bg-human-tint inline-flex items-center gap-1.5 rounded-full py-1 pr-2 pl-1"
          >
            <Avatar name={a.name} image={a.image} size={20} />
            {a.name}
            {(isAdmin || a._id === myProfileId) && authors.length > 1 && (
              <button
                onClick={() => save(ids.filter((x) => x !== a._id))}
                aria-label={`Take ${a.name} off`}
                className="text-muted hover:text-ink px-1"
              >
                ×
              </button>
            )}
          </li>
        ))}
        {!authors.length && <li className="text-muted">No one yet</li>}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <select
          value=""
          onChange={(e) => e.target.value && save([...ids, e.target.value as Id<"profiles">])}
          className="border-line text-ink rounded-lg border-[1.5px] bg-white px-3 py-2"
          aria-label={isAdmin ? "Assign to" : "Add an author"}
        >
          <option value="">{isAdmin ? "Assign to…" : "Add an author…"}</option>
          {others.map((p) => (
            <option key={p._id} value={p._id}>
              {p.name}
            </option>
          ))}
        </select>
        <button onClick={onDone} className="text-muted underline">
          Done
        </button>
      </div>
      {error && <p className="text-reject mt-2 text-sm">{error}</p>}
    </div>
  );
}

// A memo's people, falling back to its single author while an older backend is deployed.
export function authorsOf<P extends Person & { bot?: boolean }>(m: {
  authors?: P[];
  author: P | null;
}): P[] {
  return m.authors ?? (m.author && !m.author.bot ? [m.author] : []);
}
