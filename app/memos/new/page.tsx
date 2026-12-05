"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";

// Proposing a session starts with a memo. It stays a draft until you publish it.
export default function NewMemo() {
  const me = useQuery(api.profiles.me);
  const create = useMutation(api.memos.create);
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const slug = await create({ title });
      router.push(`/memos/${slug}`);
    } catch (err) {
      setError(err instanceof ConvexError ? String(err.data) : "Couldn’t create it. Try again.");
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-5 py-16 sm:px-8">
      <h1 className="text-5xl font-black tracking-[-0.04em]">New memo</h1>
      <p className="text-muted mt-3">
        Sessions are built around memos. Write one, publish it, and it can get a slot.
      </p>
      {me === undefined ? null : !me?.canParticipate ? (
        <p className="bg-surface mt-8 rounded-xl p-4">
          Accepted attendees can write memos.{" "}
          <Link href="/rsvp" className="underline">
            {me ? "Check your RSVP" : "Request an invite"}
          </Link>
          .
        </p>
      ) : (
        <form onSubmit={submit} className="mt-8 flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 font-medium">
            Title
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What’s hard about…"
              className="border-ink rounded-lg border-[1.5px] px-3 py-2.5 font-serif text-xl"
            />
          </label>
          {error && <p className="text-reject">{error}</p>}
          <button className="bg-ink hover:bg-agent self-start rounded-lg px-5 py-2.5 font-bold text-white">
            Start the draft
          </button>
        </form>
      )}
    </main>
  );
}
