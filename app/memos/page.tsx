"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useState, type FormEvent } from "react";
import { Avatar } from "@/components/avatar";
import { api } from "@/convex/_generated/api";

export default function Memos() {
  const memos = useQuery(api.memos.list);
  const me = useQuery(api.profiles.me);
  return (
    <main className="mx-auto max-w-4xl px-5 py-12">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Memos</h1>
          <p className="mt-2 max-w-xl text-canopy-soft">
            Each session starts with silent reading of one of these. Anyone
            can read; accepted attendees can edit, comment, and react.
          </p>
        </div>
      </div>
      {me?.canParticipate && <NewMemo />}
      <ul className="mt-8 divide-y divide-mist border-y border-mist">
        {memos?.map((m) => (
          <li key={m._id}>
            <Link
              href={`/memos/${m._id}`}
              className="group block py-5 no-underline"
            >
              <h2 className="text-xl font-semibold group-hover:text-leaf">
                {m.title}
              </h2>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-canopy-soft">
                {m.sourceAuthor ? (
                  <span>Mirrored from {m.sourceAuthor}</span>
                ) : m.author && !m.author.bot ? (
                  <span className="flex items-center gap-1.5">
                    <Avatar name={m.author.name} image={m.author.image} size={18} />
                    {m.author.name}
                  </span>
                ) : (
                  <span>Open for an author</span>
                )}
                <span>{m.words} words</span>
                <span>
                  {m.commentCount === 1
                    ? "1 comment"
                    : `${m.commentCount} comments`}
                </span>
              </p>
              {m.excerpt && (
                <p className="mt-2 line-clamp-2 font-serif text-[1.05rem] text-canopy-soft">
                  {m.excerpt}
                </p>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}

function NewMemo() {
  const create = useMutation(api.memos.create);
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const id = await create({ title });
      router.push(`/memos/${id}`);
    } catch (err) {
      setError(err instanceof ConvexError ? String(err.data) : "Couldn't create it.");
    }
  }
  return (
    <form onSubmit={submit} className="mt-8 flex flex-wrap gap-2">
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Title of a memo you'll write"
        className="min-w-0 flex-1 rounded-full border border-mist bg-paper px-4 py-2"
      />
      <button className="rounded-full bg-canopy px-5 py-2 text-sky hover:bg-leaf">
        Start a memo
      </button>
      {error && <p className="w-full text-warn">{error}</p>}
    </form>
  );
}
