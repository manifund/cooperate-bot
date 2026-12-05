import Link from "next/link";

// Organizer tools that aren't about people. Add new ones here as they're built.
const TOOLS: { href: string; name: string; what: string }[] = [
  {
    href: "/improvements",
    name: "@bot runs",
    what: "Every request to @bot, its pull request, and the log of what it did.",
  },
  {
    href: "/agents",
    name: "Agent keys",
    what: "Make or revoke keys so an AI can use the site as you.",
  },
];

export function Tools() {
  return (
    <section className="mt-10 max-w-2xl">
      <ul className="divide-line border-line divide-y border-y">
        {TOOLS.map((t) => (
          <li key={t.href}>
            <Link href={t.href} className="group block py-4 no-underline">
              <span className="group-hover:text-agent text-xl font-bold">{t.name}</span>
              <span className="text-muted mt-0.5 block">{t.what}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="font-bot border-agent-tint-2 bg-agent-tint text-agent-text mt-8 rounded-xl border px-4 py-3">
        Need another organizer tool? Ask @bot in{" "}
        <Link href="/chat/site" className="underline">
          #site
        </Link>{" "}
        to build it, and add it to this tab.
      </p>
    </section>
  );
}
