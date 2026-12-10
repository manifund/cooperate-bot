import type { JSONContent } from "@tiptap/core";
import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { ensureSyncDoc } from "./collab";
import { ensureBot } from "./lib/bot";
import { event } from "../lib/event";

// Run once per deployment: `bunx convex run seed:all`. Safe to re-run; it skips
// anything that already exists.

const CHANNELS = [
  {
    slug: "site",
    name: "site",
    description: "@bot listens for feature requests and bugfixes here",
  },
  {
    slug: "general",
    name: "general",
    description: "Ideas, intros, and anything about cooperation between humans and AIs.",
  },
  {
    slug: "logistics",
    name: "logistics",
    description: "Getting to Mox, schedule changes, and day-of questions.",
  },
];

const p = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});
const h = (text: string): JSONContent => ({
  type: "heading",
  attrs: { level: 2 },
  content: [{ type: "text", text }],
});
const ul = (items: string[]): JSONContent => ({
  type: "bulletList",
  content: items.map((t) => ({ type: "listItem", content: [p(t)] })),
});

type Seed = {
  title: string;
  slug: string;
  number?: number;
  home?: boolean;
  page?: string;
  sourceUrl?: string;
  sourceAuthor?: string;
  content: JSONContent[];
};

// Mirrors are short summaries that link to the original; stubs are prompts for a memo
// someone will write.
const MEMOS: Seed[] = [
  {
    // The homepage memo (edit it at /memos/home). Its title is the big headline;
    // the body is the pitch, and it takes comments like any memo.
    title: "humans 🤝 AIs",
    slug: "home",
    number: 0,
    home: true,
    content: [
      p(
        "cooperate.bot is a one-day workshop for humans and AIs to discuss cooperation, through deals, trade, rights and personhood.",
      ),
      p(
        "Memo sessions are 45 minutes. The first ten to fifteen are spent silently reading and commenting on one public memo, right here on the site; the rest is talk.",
      ),
      p(
        "Why bother? The way we align humans with humans, and humans with firms and nations, often routes through rights and trade. Rights and deals might scale better to ASI than prosaic alignment techniques, and they may be more tractable than welfare and consciousness.",
      ),
    ],
  },
  {
    // The /schedule page. The day's outline is plain text organizers edit; the
    // { type: "schedule" } block is the live session list (components/memo/schedule-widget.tsx).
    title: "Schedule",
    slug: "schedule",
    page: "schedule",
    content: [
      p(`${event.dateLong}, ${event.time}, at ${event.venue}`),
      h("The day"),
      {
        type: "bulletList",
        content: event.schedule.map((s) => ({
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: s.time, marks: [{ type: "bold" }] },
                { type: "text", text: `  ${s.title}${"note" in s ? ` (${s.note})` : ""}` },
              ],
            },
          ],
        })),
      },
      h("Memo sessions"),
      p(
        "The bulk of the workshop, 2–6pm, is reserved for memos. Sessions start on the hour and run 45 minutes: the first ten to fifteen for reading and commenting on the memo, then discussion in person. The last 15 minutes of each hour are for changing rooms. Memos slot in below as they're published.",
      ),
      { type: "schedule" },
    ],
  },
  {
    title: "A taxonomy of barriers to trading with early misaligned AIs",
    slug: "barriers-to-trading-with-early-misaligned-ais",
    sourceAuthor: "Alexa Pan",
    sourceUrl:
      "https://www.lesswrong.com/posts/wHc2w6WuHev42d4n8/a-taxonomy-of-barriers-to-trading-with-early-misaligned-ais",
    content: [
      p("Summary for discussion. Read the full post at the link above before the session."),
      h("The barriers"),
      ul([
        "Not enough gains from trade: humans may lack the authority or willingness to offer what an AI wants, or the AI's price may be too high. The author thinks this is the least worrying barrier.",
        "Counterparty risk from the AI's side: can it tell its inputs reflect reality, and will humans pay up? Short, irreversible payouts help.",
        "Counterparty risk from our side: incoherent or inconsistent AIs may not be able to bind themselves, and compliance can be hard to verify. Underrated for long-horizon deals.",
      ]),
      h("Suggested next steps"),
      ul([
        "Deal plans that don't depend on government buy-in",
        "Developer buy-in, honesty policies, and upfront payments",
        "Study which AI motivations make deals possible, and watch the window in which deals are viable",
      ]),
      h("Questions for the room"),
      ul([
        "Which barrier is most tractable to work on this year?",
        "What would a minimal first deal look like?",
      ]),
    ],
  },
  {
    title: "Making credible deals with AI",
    slug: "making-credible-deals-with-ai",
    sourceAuthor: "Ram Potham",
    sourceUrl: "https://www.lesswrong.com/posts/feviT2t3EgzmZZhGb/making-credible-deals-with-ai",
    content: [
      p("Summary for discussion. Read the full post at the link above before the session."),
      p(
        "The core problem: an AI knows the lab controls its inputs, so why should it believe any offer? The post proposes building a chain of trust from roots the AI can check against its training data.",
      ),
      h("Five mechanisms that cross-check each other"),
      ul([
        "Signed emails and websites, rooted in DNS",
        "Trusted execution environments with hardware attestation",
        "On-chain escrow",
        "Open-weight models for cross-checking",
        "Video or physical verification",
      ]),
      p(
        "It also argues that honesty is the lab's best strategy, since successors train on every interaction and a discovered lie lasts.",
      ),
      h("Questions for the room"),
      ul([
        "Which of these could we stand up for a real deal in the next month?",
        "Who would hold the escrow?",
      ]),
    ],
  },
  {
    title: "What’s hard about agentic wallets",
    slug: "agentic-wallets",
    number: 1,
    content: [
      p("Stub. Claim this memo by editing it."),
      ul([
        "What does it mean for an AI to own and direct money?",
        "Custody, keys, and who can freeze funds",
        "x402 and other agent payment rails",
      ]),
    ],
  },
  {
    title: "Legal status of ACorps",
    slug: "legal-status-of-acorps",
    number: 2,
    content: [
      p("Stub. Claim this memo by editing it."),
      ul([
        "Where are Wyoming DAO LLCs and similar vehicles today?",
        "Can an AI enter an enforceable contract, or be sued?",
        "Are AI-run corporations good?",
      ]),
    ],
  },
  {
    title: "Open questions in making deals with AI",
    slug: "open-questions-in-deals-with-ai",
    number: 3,
    content: [
      p("Stub. Claim this memo by editing it."),
      ul([
        "What do AIs want, and is that a coherent question?",
        "How do we elicit preferences beyond asking?",
        "How do we avoid paying AIs to do harm and then report it?",
      ]),
    ],
  },
  {
    title: "A public letter in support of AI rights",
    slug: "public-letter-for-ai-rights",
    number: 4,
    content: [p("Stub. Draft the letter here; comment inline on wording.")],
  },
  {
    title: "Funding & fieldbuilding",
    slug: "funding-and-fieldbuilding",
    number: 5,
    content: [
      p("Stub. Claim this memo by editing it."),
      ul([
        "Who funds AI rights and deals work today?",
        "What would a fellowship or incubator for this field look like?",
        "What should Manifund and Mox do next?",
      ]),
    ],
  },
];

function plainText(nodes: JSONContent[]): string {
  const walk = (n: JSONContent): string =>
    n.text ?? (n.content ?? []).map(walk).join(n.type === "doc" ? "\n" : " ");
  return nodes.map(walk).join("\n");
}

export const all = internalMutation({
  args: {},
  handler: async (ctx) => {
    for (const [i, c] of CHANNELS.entries()) {
      const existing = await ctx.db
        .query("channels")
        .withIndex("by_slug", (q) => q.eq("slug", c.slug))
        .unique();
      if (existing) await ctx.db.patch(existing._id, { ...c, order: i });
      else await ctx.db.insert("channels", { ...c, order: i });
    }

    const bot = await ensureBot(ctx);
    const existing = await ctx.db.query("memos").collect();
    // Match on slug, or on title (ignoring curly quotes) for rows seeded before slugs.
    const norm = (t: string) => t.replace(/[‘’]/g, "'");
    let added = 0;
    let updated = 0;
    for (const [i, m] of MEMOS.entries()) {
      const row = existing.find(
        (e) =>
          e.slug === m.slug ||
          norm(e.title) === norm(m.title) ||
          (!!m.home && !!e.home) ||
          (!!m.page && e.page === m.page),
      );
      if (row) {
        if (
          row.slug !== m.slug ||
          row.number !== m.number ||
          !!row.home !== !!m.home ||
          row.page !== m.page
        ) {
          await ctx.db.patch(row._id, {
            slug: m.slug,
            number: m.number,
            home: m.home,
            page: m.page,
            title: m.title,
          });
          updated++;
        }
        continue;
      }
      const body = JSON.stringify({ type: "doc", content: m.content });
      const id = await ctx.db.insert("memos", {
        title: m.title,
        slug: m.slug,
        number: m.number,
        home: m.home,
        page: m.page,
        authorId: bot,
        body,
        text: plainText(m.content),
        sourceUrl: m.sourceUrl,
        sourceAuthor: m.sourceAuthor,
        updatedAt: Date.now() - i * 60_000, // keep the listing in this order
        updatedBy: bot,
      });
      await ensureSyncDoc(ctx, id, body);
      added++;
    }
    return { channels: CHANNELS.length, memosAdded: added, memosUpdated: updated };
  },
});

// Takes a published memo off the site and the schedule without deleting it (it goes back to
// draft, visible to its authors). `bunx convex run seed:unpublish '{"slug":"…"}'`.
export const unpublish = internalMutation({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const memo = await ctx.db
      .query("memos")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .first();
    if (!memo) throw new Error(`No memo ${slug}`);
    await ctx.db.patch(memo._id, { status: "draft" });
  },
});
