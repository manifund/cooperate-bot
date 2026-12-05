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
      <p className="text-muted mt-2">
        {rows.filter((r) => r.status === "accepted").length} accepted,{" "}
        {rows.filter((r) => r.status === "requested").length} waiting.
      </p>
      <ul className="divide-line border-line mt-8 divide-y border-y">
        {sorted.map((r) => (
          <Row key={r._id} r={r} setStatus={setStatus} />
        ))}
      </ul>
      <Whitelist />
    </main>
  );
}

function Row({
  r,
  setStatus,
}: {
  r: Doc<"profiles">;
  setStatus: (a: {
    id: Doc<"profiles">["_id"];
    status: Doc<"profiles">["status"];
  }) => Promise<unknown>;
}) {
  return (
    <li className="flex flex-wrap items-start gap-4 py-4">
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {r.name} <span className="text-muted font-normal">{r.email}</span>
          {r.invited && <span className="text-agent-text ml-2 text-sm font-normal">invited</span>}
          {r.attending && (
            <span className="bg-surface ml-2 rounded-full px-2 py-0.5 text-sm font-normal">
              {r.attending}
            </span>
          )}
        </p>
        {r.affiliation && <p className="text-muted">{r.affiliation}</p>}
        {r.bio && <p className="mt-1 font-serif">{r.bio}</p>}
        {r.aiAlong && r.aiAlong !== "no" && (
          <p className="text-agent-text mt-1 text-sm">Bringing an AI: {r.aiAlong}</p>
        )}
        {r.memoIdea && (
          <p className="bg-surface mt-1 rounded-lg px-3 py-2 text-sm">Memo idea: {r.memoIdea}</p>
        )}
        {r.note && <p className="bg-human-tint mt-1 rounded-lg px-3 py-2 text-sm">{r.note}</p>}
      </div>
      <div className="flex gap-2">
        {(["accepted", "requested", "declined"] as const).map((s) => (
          <button
            key={s}
            onClick={() => setStatus({ id: r._id, status: s })}
            className={`rounded-full px-3 py-1 text-sm ${
              r.status === s ? "bg-ink text-white" : "border-line hover:bg-surface border"
            }`}
          >
            {s === "accepted" ? "Accept" : s === "declined" ? "Decline" : "Waiting"}
          </button>
        ))}
      </div>
    </li>
  );
}

// The invite whitelist (convex/invites.ts). Public rows show under "Invited" on /people.
function Whitelist() {
  const rows = useQuery(api.invites.allForAdmin);
  const add = useMutation(api.invites.add);
  const setPublic = useMutation(api.invites.setPublic);
  const remove = useMutation(api.invites.remove);
  const [f, setF] = useState({ name: "", email: "", relevance: "", public: true });
  async function submit(e: FormEvent) {
    e.preventDefault();
    await add(f);
    setF({ name: "", email: "", relevance: "", public: true });
  }
  if (!rows) return null;
  const sorted = [...rows].sort((a, b) => a.name.localeCompare(b.name));
  const counts = (["yes", "maybe", "no"] as const).map(
    (a) => `${rows.filter((r) => r.attending === a).length} ${a}`,
  );
  const input = "border-line rounded-lg border bg-white px-3 py-1.5";
  return (
    <section className="mt-14">
      <h2 className="text-3xl font-black tracking-[-0.03em]">Invite whitelist</h2>
      <p className="text-muted mt-2">
        {rows.length} invited · {rows.filter((r) => r.signedUp).length} signed in ·{" "}
        {counts.join(", ")}. Signing in with one of these emails accepts you. Public ones are listed
        on /people until they RSVP.
      </p>
      <form onSubmit={submit} className="mt-6 flex flex-wrap items-center gap-2">
        <input
          required
          placeholder="Name"
          value={f.name}
          onChange={(e) => setF({ ...f, name: e.target.value })}
          className={input}
        />
        <input
          required
          type="email"
          placeholder="Email"
          value={f.email}
          onChange={(e) => setF({ ...f, email: e.target.value })}
          className={input}
        />
        <input
          placeholder="Relevance (public if listed)"
          value={f.relevance}
          onChange={(e) => setF({ ...f, relevance: e.target.value })}
          className={`${input} min-w-64 flex-1`}
        />
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={f.public}
            onChange={(e) => setF({ ...f, public: e.target.checked })}
          />
          List publicly
        </label>
        <button className="bg-ink rounded-full px-4 py-1.5 text-white">Add invite</button>
      </form>
      <ul className="divide-line border-line mt-6 divide-y border-y">
        {sorted.map((r) => (
          <li key={r._id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
            <div className="min-w-0 flex-1">
              <span className="font-semibold">{r.name}</span>{" "}
              <span className="text-muted">{r.email}</span>
              {r.relevance && <span className="text-muted"> · {r.relevance}</span>}
              {r.notes && <p className="text-muted text-sm">{r.notes}</p>}
            </div>
            <span className="text-sm">{r.attending ?? (r.signedUp ? "signed in" : "")}</span>
            <label className="flex items-center gap-1.5 text-sm">
              <input
                type="checkbox"
                checked={r.public}
                onChange={(e) => setPublic({ id: r._id, public: e.target.checked })}
              />
              public
            </label>
            <button
              onClick={() => {
                if (confirm(`Take ${r.name} off the whitelist?`)) void remove({ id: r._id });
              }}
              className="text-muted hover:text-reject text-sm"
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
