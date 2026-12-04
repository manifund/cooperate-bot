"use client";

import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { Suspense, useState, type FormEvent } from "react";
import { SignIn } from "@/app/sign-in/sign-in";
import { api } from "@/convex/_generated/api";
import { calendarUrl, event } from "@/lib/event";

type AiAlong = "no" | "claude" | "chatgpt" | "other";

export default function Rsvp() {
  const me = useQuery(api.profiles.me);
  const [editing, setEditing] = useState(false);
  const p = me?.profile;

  return (
    <main className="mx-auto max-w-xl px-5 py-14 sm:px-8">
      <p className="font-mono text-[13px] text-muted">
        {event.date} · {event.time} · {event.venue}, {event.address}
      </p>
      <h1 className="mt-3 text-5xl font-black tracking-[-0.04em]">
        {p?.status === "accepted" ? "You’re going" : "Request an invite"}
      </h1>
      <p className="mt-3 text-muted">
        {event.size}. Organizers review every request. Once you’re in, you can comment,
        react, chat and write memos.
      </p>

      {me === undefined ? null : me === null ? (
        <div className="mt-8">
          <p className="font-medium">First, sign in so we know who’s asking.</p>
          <Suspense>
            <SignIn next="/rsvp" />
          </Suspense>
        </div>
      ) : p && !editing ? (
        <Status status={p.status} onEdit={() => setEditing(true)} />
      ) : (
        <RsvpForm
          initial={{
            name: p?.name ?? me.name ?? "",
            affiliation: p?.affiliation ?? "",
            url: p?.url ?? "",
            bio: p?.bio ?? "",
            memoIdea: p?.memoIdea ?? "",
            aiAlong: (p?.aiAlong ?? "no") as AiAlong,
          }}
          email={me.email}
          isUpdate={!!p}
          onDone={() => setEditing(false)}
        />
      )}
    </main>
  );
}

function Status({ status, onEdit }: { status: string; onEdit: () => void }) {
  return (
    <div className="mt-8 flex flex-col gap-5">
      {status === "accepted" ? (
        <>
          <p className="text-lg">Next steps:</p>
          <ul className="flex list-disc flex-col gap-1.5 pl-5">
            <li>
              <Link href="/memos" className="underline">Comment on a memo</Link>, or{" "}
              <Link href="/memos/new" className="underline">write one</Link>.
            </li>
            <li>
              <Link href="/people" className="underline">See who’s coming</Link>.
            </li>
            <li>
              <a href={calendarUrl()} target="_blank" rel="noopener noreferrer" className="underline">
                Add it to your calendar
              </a>
              .
            </li>
          </ul>
        </>
      ) : status === "requested" ? (
        <p className="rounded-xl bg-agent-tint p-4">
          Request received. An organizer will confirm by email. You can read everything meanwhile.
        </p>
      ) : (
        <p className="rounded-xl bg-surface p-4">
          We couldn’t fit you in this time. We’ll let you know about future memo sessions.
        </p>
      )}
      <button onClick={onEdit} className="self-start rounded-lg border-[1.5px] border-ink px-4 py-2 font-medium">
        Edit your profile
      </button>
    </div>
  );
}

type Fields = {
  name: string;
  affiliation: string;
  url: string;
  bio: string;
  memoIdea: string;
  aiAlong: AiAlong;
};

function RsvpForm({
  initial,
  email,
  isUpdate,
  onDone,
}: {
  initial: Fields;
  email: string;
  isUpdate: boolean;
  onDone: () => void;
}) {
  const rsvp = useMutation(api.profiles.rsvp);
  const [f, setF] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Fields) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await rsvp(f);
      onDone();
    } catch (err) {
      setError(err instanceof ConvexError ? String(err.data) : "Couldn’t save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const input = "mt-1.5 w-full rounded-lg border-[1.5px] border-ink px-3 py-2.5 font-normal focus:border-agent focus:outline-none";
  const label = "block font-medium";
  return (
    <form onSubmit={submit} className="mt-8 flex flex-col gap-5">
      <p className="text-sm text-muted">Signed in as {email}</p>
      <label className={label}>
        Name
        <input required value={f.name} onChange={set("name")} className={input} />
      </label>
      <fieldset>
        <legend className="font-medium">Bringing an AI along?</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {(
            [
              ["no", "No"],
              ["claude", "Claude"],
              ["chatgpt", "ChatGPT"],
              ["other", "Other"],
            ] as const
          ).map(([v, l]) => (
            <label
              key={v}
              className={`cursor-pointer rounded-full border-[1.5px] px-4 py-1.5 ${
                f.aiAlong === v ? "border-agent bg-agent text-white" : "border-ink"
              }`}
            >
              <input
                type="radio"
                name="aiAlong"
                value={v}
                checked={f.aiAlong === v}
                onChange={() => setF({ ...f, aiAlong: v })}
                className="sr-only"
              />
              {l}
            </label>
          ))}
        </div>
      </fieldset>
      <label className={label}>
        What would you write a memo about? <span className="font-normal text-muted">(optional)</span>
        <textarea rows={3} value={f.memoIdea} onChange={set("memoIdea")} className={input} />
      </label>
      <label className={label}>
        Where you work, or what on <span className="font-normal text-muted">(public)</span>
        <input value={f.affiliation} onChange={set("affiliation")} className={input} />
      </label>
      <label className={label}>
        Website <span className="font-normal text-muted">(public)</span>
        <input value={f.url} onChange={set("url")} placeholder="https://" className={input} />
      </label>
      <label className={label}>
        Short bio <span className="font-normal text-muted">(public)</span>
        <textarea rows={2} value={f.bio} onChange={set("bio")} className={input} />
      </label>
      {error && <p className="text-reject">{error}</p>}
      <button
        disabled={busy}
        className="self-start rounded-lg bg-ink px-5 py-2.5 font-bold text-white hover:bg-agent disabled:opacity-50"
      >
        {isUpdate ? "Save" : "Request invite"}
      </button>
    </form>
  );
}
