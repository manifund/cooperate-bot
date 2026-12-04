// Everything event-specific lives here, so the site can be forked for another
// workshop or memo session by editing this file (and convex/seed.ts).

export const event = {
  name: "cooperate.bot",
  // The homepage headline (Memo 00): plain part, then the part in AI blue.
  headline: ["Humans and AIs,", "cooperating"],
  kicker: "You are reading the homepage. It takes comments.",
  tagline:
    "A one-day workshop for humans and AIs on cooperation: deals, trade, rights, and personhood.",
  date: "Dec 11",
  dateLong: "Friday, December 11, 2026",
  time: "2–8pm",
  // For "Add to calendar" (UTC, Pacific is UTC-8 in December).
  startsAt: "20261211T220000Z",
  endsAt: "20261212T040000Z",
  venue: "Mox",
  address: "1680 Mission St, SF",
  size: "25–50 people, invite-only",
  organizer: { name: "Manifund", url: "https://manifund.org" },
  repoUrl: "https://github.com/manifund/cooperate-bot",

  // Draft program. Sessions point at memos by slug; "open" slots invite proposals.
  sessions: [
    { time: "2:30", room: "Room A", memo: "agentic-wallets" },
    { time: "2:30", room: "Room B", memo: "legal-status-of-acorps" },
    { time: "3:00", room: "Room A", memo: "open-questions-in-deals-with-ai" },
  ],
  schedule: [
    { time: "2:00", title: "Arrive, coffee, introductions" },
    { time: "2:30", title: "Memo sessions, round 1", note: "Two rooms, 30 minutes each" },
    { time: "4:00", title: "Break" },
    { time: "4:15", title: "Memo sessions, round 2" },
    { time: "5:45", title: "Dinner" },
    { time: "6:30", title: "Unconference: proposals from the day" },
    { time: "7:30", title: "Closing: what we'll build next" },
    { time: "8:00", title: "End" },
  ],
} as const;

export function calendarUrl() {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.name,
    dates: `${event.startsAt}/${event.endsAt}`,
    location: `${event.venue}, ${event.address}`,
    details: `${event.tagline} https://cooperate.bot`,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}
