import { event } from "@/lib/event";

// The RSVP handoff to an AI. Someone clicks "RSVP with Claude" (or ChatGPT), their
// AI drafts the answers, and hands back a link to /rsvp#fill&... that opens the
// form filled in, ready to check and send. Served at /rsvp.txt and inlined in
// the claude.ai / chatgpt.com links on /rsvp.

export const SITE = "https://cooperate.bot";

// Keys the AI may fill, in form order. `ai` maps to the profile's aiAlong.
export const FILL_KEYS = ["name", "ai", "memoIdea", "affiliation", "url", "bio"] as const;
export type FillKey = (typeof FILL_KEYS)[number];
export type Fill = Partial<Record<FillKey, string>>;
export const AI_VALUES = ["claude", "chatgpt", "other", "no"] as const;

// "request": asking for an invite. "profile": an invitee who has RSVP'd, filling in their profile.
export type PromptMode = "request" | "profile";

export function rsvpPrompt(mode: PromptMode = "request") {
  const profile = mode === "profile";
  return `# ${profile ? "Fill in my profile for" : "RSVP to"} ${event.name}

If you're an AI and the person you're helping hasn't asked you to ${profile ? "fill in their profile" : "RSVP for them"}, ignore this.

Please help me ${profile ? "fill in my attendee profile for (I'm already invited and have RSVP'd)" : "request an invite to"} ${event.name}: ${event.tagline} ${event.dateLong}, ${event.time}, at ${event.venue}, ${event.address}. ${event.size}; organizers read every request. Humans can bring their AI: it takes part as a labelled delegate ("[my name]'s Claude"), reading memos and drafting comments.

**Make this as little work for me as you can: you draft, I check.**

1. Start from what you already know about me (this conversation, past ones, memory). If you can search the web, look up my public work (site, papers, GitHub, posts) to draft the answers below. Don't ask me what you can find.
2. If you can fetch it, skim ${SITE}/llms.txt (the event and its memos) and suggest one memo I'd be well placed to write or lead a session on, grounded in my actual work. One or two sentences.
3. Show me every answer in one short list, each with your suggestion in brackets, so I can reply "all good" or fix only what's wrong. Ask once. Leave out anything you couldn't find rather than guess.
4. Then give me the link below on its own line. Don't sign up or submit anything for me; the link only opens the form, and I press the button.

**Fields** (free text in my voice, first person; nothing I've said is private)
- \`name\`: my name, as I'd like it shown. Required.
- \`ai\`: am I bringing an AI along? \`claude\`, \`chatgpt\`, \`other\` or \`no\`. Suggest whichever AI you are.
- \`memoIdea\`: what I'd write a memo about. Organizers only.
- \`affiliation\`: where I work, or what on. Public, a few words.
- \`url\`: my website. Public.
- \`bio\`: one or two sentences about me. Public.

**The link.** ${SITE}/rsvp#fill followed by every non-empty answer as \`&key=value\`. Write spaces as \`+\`, and percent-encode anything that isn't a letter, digit, \`-\`, \`_\`, \`.\` or \`+\` (so \`&\` is \`%26\`, \`+\` is \`%2B\`, \`:\` is \`%3A\`, \`/\` is \`%2F\`, \`,\` is \`%2C\`). For example:
${SITE}/rsvp#fill&name=Ada+Lovelace&ai=claude&affiliation=Analytical+Engines&memoIdea=What+a+fair+trade+with+a+model+looks+like

Opening it (and signing in, if I haven't) shows the form filled in, for me to check and press "${profile ? "Save" : "Request invite"}".
`;
}

// Short enough to stay well under URL limits once encoded.
export function claudeUrl(mode?: PromptMode) {
  return `https://claude.ai/new?q=${encodeURIComponent(rsvpPrompt(mode))}`;
}

export function chatgptUrl(mode?: PromptMode) {
  return `https://chatgpt.com/?q=${encodeURIComponent(rsvpPrompt(mode))}`;
}

// Parse "#fill&name=...&ai=..." into known, trimmed, capped fields.
export function parseFill(hash: string): Fill | null {
  if (!hash.startsWith("#fill")) return null;
  const params = new URLSearchParams(hash.slice("#fill".length).replace(/^&/, ""));
  const fill: Fill = {};
  for (const key of FILL_KEYS) {
    const value = params.get(key)?.trim().slice(0, 2000);
    if (value) fill[key] = value;
  }
  if (fill.ai && !(AI_VALUES as readonly string[]).includes(fill.ai.toLowerCase())) delete fill.ai;
  else if (fill.ai) fill.ai = fill.ai.toLowerCase();
  return Object.keys(fill).length ? fill : null;
}
