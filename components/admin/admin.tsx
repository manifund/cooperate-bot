"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api } from "@/convex/_generated/api";
import { People } from "./people";
import { Tools } from "./tools";

const TABS = [
  { key: "people", label: "People" },
  { key: "tools", label: "Tools" },
] as const;

// Organizers' home: everyone we've invited or who asked to come, and room for more tools.
export function Admin() {
  const me = useQuery(api.profiles.me);
  const tab = useSearchParams().get("tab") === "tools" ? "tools" : "people";
  if (me === undefined) return null;
  if (!me?.isAdmin)
    return (
      <main className="mx-auto max-w-4xl px-5 py-12">
        <p>Organizers only. Add your email to ADMIN_EMAILS in Convex.</p>
      </main>
    );
  return (
    <main className="mx-auto max-w-[1400px] px-5 py-10">
      <div className="flex flex-wrap items-end gap-x-10 gap-y-3">
        <h1 className="text-5xl font-black tracking-[-0.04em]">Admin</h1>
        <nav className="flex gap-6 pb-1.5 text-lg font-semibold">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={t.key === "people" ? "/admin" : `/admin?tab=${t.key}`}
              aria-current={tab === t.key ? "page" : undefined}
              className="text-muted aria-[current=page]:text-ink no-underline aria-[current=page]:underline aria-[current=page]:decoration-[3px] aria-[current=page]:underline-offset-8"
            >
              {t.label}
            </Link>
          ))}
        </nav>
      </div>
      {tab === "people" ? <People /> : <Tools />}
    </main>
  );
}
