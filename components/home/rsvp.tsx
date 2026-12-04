"use client";

import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";

export function Rsvp() {
  const me = useQuery(api.profiles.me);
  const [editing, setEditing] = useState(false);

  if (me === undefined) return <div className="h-40" />;
  if (me === null)
    return (
      <Link
        href="/sign-in?next=/%23rsvp"
        className="inline-block rounded-full bg-sun px-5 py-2.5 font-medium text-canopy no-underline hover:bg-sun-light"
      >
        Sign in to RSVP
      </Link>
    );

  const p = me.profile;
  if (p && !editing)
    return (
      <div>
        <p className="text-xl font-medium">
          {p.status === "accepted"
            ? "You're in. See you there."
            : p.status === "requested"
              ? "Thanks. An organizer will review your RSVP."
              : "We couldn't fit you in this time. We'll let you know about future events."}
        </p>
        <button
          onClick={() => setEditing(true)}
          className="mt-4 rounded-full border border-mist/60 px-4 py-2 hover:bg-canopy-soft"
        >
          Edit your profile
        </button>
      </div>
    );

  return (
    <RsvpForm
      initial={{
        name: p?.name ?? me.name ?? "",
        affiliation: p?.affiliation ?? "",
        url: p?.url ?? "",
        bio: p?.bio ?? "",
        note: p?.note ?? "",
      }}
      isUpdate={!!p}
      onDone={() => setEditing(false)}
    />
  );
}

type Fields = {
  name: string;
  affiliation: string;
  url: string;
  bio: string;
  note: string;
};

function RsvpForm({
  initial,
  isUpdate,
  onDone,
}: {
  initial: Fields;
  isUpdate: boolean;
  onDone: () => void;
}) {
  const rsvp = useMutation(api.profiles.rsvp);
  const [f, setF] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set =
    (k: keyof Fields) =>
    (e: { target: { value: string } }) =>
      setF({ ...f, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await rsvp(f);
      onDone();
    } catch (err) {
      setError(
        err instanceof ConvexError ? String(err.data) : "Couldn't save. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  const input =
    "mt-1 w-full rounded-lg border border-canopy-soft bg-canopy/40 px-3 py-2 text-sky placeholder:text-mist/50 focus:border-sun focus:outline-none";
  return (
    <form onSubmit={submit} className="max-w-md space-y-4">
      <label className="block">
        Name
        <input required value={f.name} onChange={set("name")} className={input} />
      </label>
      <label className="block">
        Where you work, or what on
        <input
          value={f.affiliation}
          onChange={set("affiliation")}
          className={input}
        />
      </label>
      <label className="block">
        Website
        <input
          value={f.url}
          onChange={set("url")}
          placeholder="https://"
          className={input}
        />
      </label>
      <label className="block">
        Short bio (public)
        <textarea rows={3} value={f.bio} onChange={set("bio")} className={input} />
      </label>
      <label className="block">
        Anything for the organizers? (private)
        <textarea
          rows={2}
          value={f.note}
          onChange={set("note")}
          placeholder="A memo you'd like to write, someone we should invite…"
          className={input}
        />
      </label>
      {error && <p className="text-sun">{error}</p>}
      <button
        disabled={busy}
        className="rounded-full bg-sun px-5 py-2.5 font-medium text-canopy hover:bg-sun-light disabled:opacity-60"
      >
        {isUpdate ? "Save profile" : "Send RSVP"}
      </button>
    </form>
  );
}
