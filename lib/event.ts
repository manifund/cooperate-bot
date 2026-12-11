// Everything event-specific lives here, so the site can be forked for another
// workshop or memo session by editing this file (and convex/seed.ts).

// A session pinned to a slot. Remote ones (a video call link) always go in event.remoteRoom.
// A time outside sessionTimes is for everyone: its own full-width row, no room.
// leaders names who runs it when they aren't credited on the memo (e.g. no account yet).
export type PinnedSession = {
  time: string;
  memo: string;
  room?: string;
  leaders?: string[];
  remote?: string;
};

const sessions: PinnedSession[] = [
  {
    time: "2:00",
    memo: "peter-salibs-session",
    leaders: ["Peter Salib"],
    remote: "https://meet.google.com/frb-edky-zsd",
  },
  { time: "2:00", room: "Room A", memo: "open-questions-in-deals-with-ai" },
  {
    time: "3:00",
    memo: "rachel-shus-session",
    leaders: ["Rachel Shu"],
    remote: "https://meet.google.com/cmh-ajtp-yve",
  },
  { time: "3:00", room: "Room A", memo: "making-credible-deals-with-ai" },
  { time: "4:00", room: "Room A", memo: "public-letter-for-ai-rights" },
  { time: "4:00", room: "Room B", memo: "rosie-and-carters-session" },
  { time: "5:00", room: "Room B", memo: "what-we-promise-ai-now-has-to-hold-after-it-outgrows-us" },
  { time: "5:00", room: "Room A", memo: "funding-and-fieldbuilding" },
  // Outside the memo-session hours: gets a row of its own, for everyone.
  { time: "7:00", memo: "lightning-talks" },
];

export const event = {
  name: "cooperate.bot",
  tagline:
    "A one-day workshop for humans and AIs on cooperation: deals, trade, rights, and personhood.",
  date: "Dec 11",
  dateLong: "Friday, December 11, 2026",
  time: "1–10pm",
  // For "Add to calendar" (UTC, Pacific is UTC-8 in December).
  startsAt: "20261211T210000Z",
  endsAt: "20261212T060000Z",
  venue: "Mox",
  address: "1680 Mission St, SF",
  size: "25–50 people, invite-only",
  organizer: { name: "Manifund", url: "https://manifund.org" },
  repoUrl: "https://github.com/manifund/cooperate-bot",

  // Memo sessions: one per room at each start time, 45 minutes plus 15 to change rooms.
  // lib/schedule.ts fills them with published memos, pinned ones first; the Schedule memo
  // shows the result live.
  rooms: ["Room A", "Room B", "Room C"],
  sessionTimes: ["2:00", "3:00", "4:00", "5:00"],
  sessionLength: "45 min",
  // Sessions fixed to a slot, by memo slug. Everything else slots in as it's published.
  sessions,
  // Remote sessions are always here, so the room with the screen stays the same all day.
  remoteRoom: "Room B",
  // The day's outline, seeded into the Schedule memo (organizers edit it there afterwards).
  schedule: [
    { time: "1:00", title: "Arrive, coffee, introductions" },
    { time: "2:00", title: "Memo sessions" },
    { time: "3:00", title: "Memo sessions" },
    { time: "4:00", title: "Memo sessions" },
    { time: "5:00", title: "Memo sessions" },
    { time: "6:00", title: "Dinner & social, open to +1s and friends" },
    { time: "7:00", title: "Lightning talks" },
    { time: "8:00", title: "Casual hangouts, games, chill" },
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
