"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Avatar } from "../avatar";

export function Attendees() {
  const people = useQuery(api.profiles.attendees);
  if (people === undefined) return null;
  if (people.length === 0)
    return (
      <p className="mt-4 text-mist">
        The list fills in as RSVPs are accepted.
      </p>
    );
  return (
    <ul className="mt-5 grid gap-3 sm:grid-cols-2">
      {people.map((p) => (
        <li key={p._id}>
          <Link
            href={`/people#${p._id}`}
            className="flex items-center gap-3 no-underline"
          >
            <Avatar name={p.name} image={p.image} size={36} />
            <span>
              <span className="block font-medium">{p.name}</span>
              {p.affiliation && (
                <span className="block text-sm text-mist">{p.affiliation}</span>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
