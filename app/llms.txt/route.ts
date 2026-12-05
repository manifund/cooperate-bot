import { ConvexHttpClient } from "convex/browser";
import { api } from "@/convex/_generated/api";
import { event } from "@/lib/event";
import { toMarkdown } from "@/lib/markdown";
import { memoPath } from "@/lib/memo-path";
import { scheduleMarkdown } from "@/lib/schedule";

// The whole site as plain text, for LLMs: event info, then every published memo.
export const dynamic = "force-dynamic";

export async function GET() {
  const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
  const list = (await convex.query(api.memos.list, {})).filter((m) => !m.draft);
  const memos = await Promise.all(list.map((m) => convex.query(api.memos.get, { slug: m.slug })));
  const site = process.env.SITE_URL ?? "https://cooperate.bot";
  const schedule = scheduleMarkdown(list, site);

  const lines = [
    `# ${event.name}`,
    "",
    `> ${event.tagline}`,
    "",
    `${event.dateLong}, ${event.time}, at ${event.venue}, ${event.address}. ${event.size}.`,
    "Every memo is also available as Markdown at its URL plus .md.",
    "",
    `The schedule is the Schedule memo below (${site}/schedule).`,
    "",
    "## Memos",
    "",
    ...memos.flatMap((m) =>
      m
        ? [
            `### ${m.title}`,
            `${site}${memoPath(m)} (Markdown: ${site}/memos/${m.slug}.md)`,
            m.sourceUrl ? `Summary of ${m.sourceUrl}` : "",
            "",
            toMarkdown(JSON.parse(m.body), { schedule }),
          ]
        : [],
    ),
  ];
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
