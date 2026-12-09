"use client";

import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useState } from "react";
import { Avatar, colorFor } from "@/components/avatar";
import { api } from "@/convex/_generated/api";
import type { PublicProfile } from "@/convex/lib/profiles";
import { externalUrl } from "@/lib/external-url";

// One person on /people. Your own card has an Edit button that edits it in place.
export function PersonCard({
  p,
  mine,
  maybe,
}: {
  p: PublicProfile;
  mine?: boolean;
  maybe?: boolean; // RSVP'd maybe
}) {
  const [editing, setEditing] = useState(false);
  const host = p.url?.replace(/^https?:\/\//, "").replace(/\/$/, "");
  return (
    <li
      id={p._id}
      className={`target:border-agent mb-4 break-inside-avoid rounded-2xl border-[1.5px] bg-white p-5 ${
        mine ? "border-ink" : "border-line"
      }`}
    >
      {editing ? (
        <EditForm p={p} done={() => setEditing(false)} />
      ) : (
        <>
          <div className="flex items-center gap-3.5">
            <Avatar name={p.name} image={p.image} size={48} />
            <div className="min-w-0 flex-1">
              <p className="text-base leading-5 font-semibold tracking-[-0.01em]">
                {p.name}
                {mine && <span className="text-muted ml-1.5 text-sm font-normal">(you)</span>}
                {maybe && (
                  <span className="bg-surface text-muted ml-2 rounded-full px-2 py-0.5 align-[1px] text-xs font-medium">
                    maybe
                  </span>
                )}
              </p>
              {p.affiliation && (
                <p className="text-muted mt-1 text-sm leading-[1.35]">{p.affiliation}</p>
              )}
            </div>
            {mine && (
              <button
                onClick={() => setEditing(true)}
                className="border-ink hover:bg-ink shrink-0 self-start rounded-lg border-[1.5px] px-2.5 py-0.5 text-sm font-medium hover:text-white"
              >
                Edit
              </button>
            )}
          </div>
          {p.bio && (
            // Their own words, set in the memo serif and ruled in their color.
            <p
              className="text-ink/85 mt-4 border-l-[3px] pl-3.5 font-serif text-[15px] leading-[1.6] [overflow-wrap:anywhere]"
              style={{ borderColor: colorFor(p.name) }}
            >
              {p.bio}
            </p>
          )}
          {host && (
            <a
              href={externalUrl(p.url!)}
              className="text-agent-text mt-3.5 block truncate text-sm underline decoration-1"
              rel="noopener noreferrer"
            >
              {host}
            </a>
          )}
          {mine && !p.affiliation && !p.bio && !p.url && (
            <p className="text-muted mt-3 text-sm">Add a line about yourself.</p>
          )}
        </>
      )}
    </li>
  );
}

function EditForm({ p, done }: { p: PublicProfile; done: () => void }) {
  const update = useMutation(api.profiles.updateProfile);
  const [f, setF] = useState({
    name: p.name,
    affiliation: p.affiliation ?? "",
    url: p.url ?? "",
    bio: p.bio ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set =
    (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setF({ ...f, [k]: e.target.value });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await update(f);
      done();
    } catch (err) {
      setError(err instanceof ConvexError ? String(err.data) : "Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const input =
    "mt-1 w-full rounded-lg border-[1.5px] border-ink px-3 py-2 font-normal focus:border-agent focus:outline-none";
  const label = "block text-sm font-medium";
  return (
    <form
      onSubmit={save}
      onKeyDown={(e) => e.key === "Escape" && done()}
      className="flex min-w-0 flex-1 flex-col gap-3"
    >
      <label className={label}>
        Name
        <input required autoFocus value={f.name} onChange={set("name")} className={input} />
      </label>
      <label className={label}>
        Where you work, or what on
        <input value={f.affiliation} onChange={set("affiliation")} className={input} />
      </label>
      <label className={label}>
        Website
        <input value={f.url} onChange={set("url")} placeholder="https://" className={input} />
      </label>
      <label className={label}>
        Short bio
        <textarea rows={3} value={f.bio} onChange={set("bio")} className={input} />
      </label>
      {error && <p className="text-reject text-sm">{error}</p>}
      <div className="flex gap-2">
        <button
          disabled={busy}
          className="bg-ink hover:bg-agent rounded-lg px-4 py-2 font-bold text-white disabled:opacity-50"
        >
          Save
        </button>
        <button
          type="button"
          onClick={done}
          className="text-muted hover:text-ink rounded-lg px-3 py-2 font-medium"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
