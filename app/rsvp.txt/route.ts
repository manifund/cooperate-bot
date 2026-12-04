import { rsvpPrompt } from "@/lib/rsvp-prompt";

// The RSVP instructions for any agent: "RSVP for me at https://cooperate.bot/rsvp.txt".
export function GET() {
  return new Response(rsvpPrompt(), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
