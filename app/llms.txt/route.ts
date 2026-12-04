import { ConvexHttpClient } from "convex/browser";
import { api } from "@/convex/_generated/api";
import { event } from "@/lib/event";

// The whole site as plain text, for LLMs: event info, then every memo in full.
export const dynamic = "force-dynamic";

export async function GET() {
  const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
  const list = await convex.query(api.memos.list, {});
  const memos = await Promise.all(
    list.map((m) => convex.query(api.memos.get, { id: m._id })),
  );
  const site = process.env.SITE_URL ?? "https://cooperate.bot";

  const lines = [
    `# ${event.name}`,
    "",
    `> ${event.tagline}`,
    "",
    `${event.date}, ${event.time}, at ${event.venue} in ${event.city}. ${event.size}.`,
    "",
    ...event.about,
    "",
    "## Schedule (draft)",
    ...event.schedule.map((s) => `- ${s.time} ${s.title}`),
    "",
    "## Memos",
    "",
    ...memos.flatMap((m) =>
      m
        ? [
            `### ${m.title}`,
            `${site}/memos/${m._id}`,
            m.sourceUrl ? `Summary of ${m.sourceUrl}` : "",
            "",
            m.text,
            "",
          ]
        : [],
    ),
  ];
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
