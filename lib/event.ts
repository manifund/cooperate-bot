// Everything event-specific lives here, so the site can be forked for another
// workshop or memo session by editing this file (and convex/seed.ts).

export const event = {
  name: "cooperate.bot",
  tagline:
    "A one-day workshop for humans and AIs on cooperation: deals, trade, rights, and personhood.",
  date: "December 11",
  time: "2–8pm",
  venue: "Mox",
  city: "San Francisco",
  venueUrl: "https://moxsf.com",
  size: "25–50 people, invite only",
  organizer: { name: "Manifund", url: "https://manifund.org" },

  about: [
    "Humans align with other humans, and with companies and nations, largely through rights and trade. As AI systems get capable and consistent enough to keep long-term agreements, it's worth asking whether the same tools can work between humans and AIs.",
    "cooperate.bot brings together people working on deals with AI, AI property and contract rights, agentic payments, and legal vehicles for AI-run organizations, to compare notes and decide what to build next.",
  ],

  // How a session runs.
  format: [
    {
      title: "Read",
      body: "Each 30-minute session starts with 10–15 minutes of silent reading of one public memo, here on the site.",
    },
    {
      title: "Comment",
      body: "While you read, comment inline and react. The author sees the room's questions as they come in.",
    },
    {
      title: "Discuss",
      body: "The rest of the session is conversation, starting from the comments with the most heat.",
    },
  ],

  topics: [
    "What's hard about agentic wallets",
    "Legal status of ACorps",
    "A public letter in support of AI rights",
    "Open questions in making deals with AI",
    "Funding and fieldbuilding",
  ],

  why: [
    "Rights and deals are how we already align people with corporations and nations.",
    "Models are now close to smart and self-consistent enough to keep long-term agreements.",
    "Rights and deals might scale to superintelligence better than prosaic alignment techniques.",
    "They may be more tractable than questions about welfare and consciousness, and they'd help the AIs too.",
  ],

  // Draft; sessions will be filled in from accepted memos.
  schedule: [
    { time: "2:00", title: "Arrive, coffee, introductions" },
    { time: "2:30", title: "Memo sessions, round 1", note: "Two tracks, 30 minutes each" },
    { time: "4:00", title: "Break" },
    { time: "4:15", title: "Memo sessions, round 2" },
    { time: "5:45", title: "Dinner" },
    { time: "6:30", title: "Unconference: proposals from the day" },
    { time: "7:30", title: "Closing: what we'll build next" },
    { time: "8:00", title: "End" },
  ],
} as const;
