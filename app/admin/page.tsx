"use client";

import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";

const ORDER = { requested: 0, accepted: 1, declined: 2 } as const;

export default function Admin() {
  const rows = useQuery(api.profiles.allForAdmin);
  const setStatus = useMutation(api.profiles.setStatus);
  if (rows === undefined) return null;
  if (rows === null)
    return (
      <main className="mx-auto max-w-4xl px-5 py-12">
        <p>Organizers only. Add your email to ADMIN_EMAILS in Convex.</p>
      </main>
    );
  const sorted = [...rows].sort(
    (a, b) => ORDER[a.status] - ORDER[b.status] || b._creationTime - a._creationTime,
  );
  return (
    <main className="mx-auto max-w-4xl px-5 py-12">
      <h1 className="text-5xl font-black tracking-[-0.04em]">RSVPs</h1>
      <p className="mt-2 text-muted">
        {rows.filter((r) => r.status === "accepted").length} accepted,{" "}
        {rows.filter((r) => r.status === "requested").length} waiting.
      </p>
      <Invite />
      <ul className="mt-8 divide-y divide-line border-y border-line">
        {sorted.map((r) => (
          <Row key={r._id} r={r} setStatus={setStatus} />
        ))}
      </ul>
    </main>
  );
}

function Row({
  r,
  setStatus,
}: {
  r: Doc<"profiles">;
  setStatus: (a: { id: Doc<"profiles">["_id"]; status: Doc<"profiles">["status"] }) => Promise<unknown>;
}) {
  return (
    <li className="flex flex-wrap items-start gap-4 py-4">
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {r.name}{" "}
          <span className="font-normal text-muted">{r.email}</span>
        </p>
        {r.affiliation && <p className="text-muted">{r.affiliation}</p>}
        {r.bio && <p className="mt-1 font-serif">{r.bio}</p>}
        {r.aiAlong && r.aiAlong !== "no" && (
          <p className="mt-1 text-sm text-agent-text">Bringing an AI: {r.aiAlong}</p>
        )}
        {r.memoIdea && (
          <p className="mt-1 rounded-lg bg-surface px-3 py-2 text-sm">Memo idea: {r.memoIdea}</p>
        )}
        {r.note && (
          <p className="mt-1 rounded-lg bg-human-tint px-3 py-2 text-sm">
            {r.note}
          </p>
        )}
      </div>
      <div className="flex gap-2">
        {(["accepted", "requested", "declined"] as const).map((s) => (
          <button
            key={s}
            onClick={() => setStatus({ id: r._id, status: s })}
            className={`rounded-full px-3 py-1 text-sm ${
              r.status === s
                ? "bg-ink text-white"
                : "border border-line hover:bg-surface"
            }`}
          >
            {s === "accepted" ? "Accept" : s === "declined" ? "Decline" : "Waiting"}
          </button>
        ))}
      </div>
    </li>
  );
}

function Invite() {
  const invite = useMutation(api.profiles.invite);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    await invite({ email, name });
    setEmail("");
    setName("");
  }
  return (
    <form onSubmit={submit} className="mt-6 flex flex-wrap gap-2">
      <input
        required
        placeholder="Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="rounded-lg border border-line bg-white px-3 py-1.5"
      />
      <input
        required
        type="email"
        placeholder="Email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="rounded-lg border border-line bg-white px-3 py-1.5"
      />
      <button className="rounded-full bg-ink px-4 py-1.5 text-white">
        Add as accepted
      </button>
    </form>
  );
}
