"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { use } from "react";
import { MemoView } from "@/components/memo/memo-view";
import { api } from "@/convex/_generated/api";

export default function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const memo = useQuery(api.memos.get, { slug });
  if (memo === undefined) return <main className="min-h-screen" />;
  if (memo === null)
    return (
      <main className="mx-auto max-w-3xl px-8 py-16">
        <p>
          There’s no memo here.{" "}
          <Link href="/memos" className="underline">
            See all memos
          </Link>
          .
        </p>
      </main>
    );
  return (
    <main>
      <MemoView key={memo._id} memo={memo} variant="doc" />
    </main>
  );
}
