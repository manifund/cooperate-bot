# cooperate.bot

Site for [cooperate.bot](https://cooperate.bot), a one-day, memo-driven workshop on cooperation between humans and AIs (deals, trade, rights, personhood), run by Manifund at Mox.

Everything is publicly readable. People sign in and RSVP; organizers accept them; accepted attendees can write and edit memos, comment inline, react, and chat.

## Stack

Next.js 16 (App Router) + Tailwind v4, Convex (data and realtime), Better Auth running inside Convex via `@convex-dev/better-auth` (Google + email magic link), Tiptap 3 for memos. Same shape as [just-write](https://github.com/manifund/just-write).

## Setup

```bash
bun install
bunx convex dev            # first run: create a project (Manifund team); writes .env.local
```

Then, in another terminal:

```bash
# Add the site URL for Better Auth's HTTP routes (same as NEXT_PUBLIC_CONVEX_URL, but .convex.site)
echo "NEXT_PUBLIC_CONVEX_SITE_URL=https://<your-deployment>.convex.site" >> .env.local
echo "SITE_URL=http://localhost:3000" >> .env.local

bunx convex env set BETTER_AUTH_SECRET "$(openssl rand -base64 32)"
bunx convex env set SITE_URL http://localhost:3000
bunx convex env set ADMIN_EMAILS you@example.com          # comma-separated; organizers
# Optional:
bunx convex env set RESEND_API_KEY re_...                 # otherwise magic links are logged in the Convex dashboard
bunx convex env set RESEND_FROM "cooperate.bot <hello@cooperate.bot>"
bunx convex env set GOOGLE_CLIENT_ID ...                  # redirect URI: <SITE_URL>/api/auth/callback/google
bunx convex env set GOOGLE_CLIENT_SECRET ...

bunx convex run seed:all   # the two chat channels and starter memos; safe to re-run
bun dev                    # http://localhost:3000
```

Sign in with an `ADMIN_EMAILS` address and RSVP; organizers are accepted automatically. Review other RSVPs at `/admin`.

## Deploy

Vercel project `cooperate-bot` on the Manifund team, linked to this repo; pushes to `main` deploy to production. Like just-write, there's one Convex deployment: production builds run `convex dev --once` (see `vercel.json`) to push `convex/` first. Vercel needs `CONVEX_DEPLOY_KEY` (a dev deploy key from the Convex dashboard), `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CONVEX_SITE_URL`, and `SITE_URL`. Auth accepts requests from `localhost:3000` and `cooperate.bot` (`ORIGINS` in `convex/auth.ts`); add hosts there, and add `<host>/api/auth/callback/google` to the Google OAuth client's redirect URIs.

## Map

- `lib/event.ts`: all event copy (date, venue, schedule, format). Edit this to fork the site for another workshop.
- `convex/seed.ts`: chat channels (`#general`, `#logistics`) and starter memos (two mirrored LessWrong posts as summaries, plus stubs from the example topics).
- `convex/schema.ts`: `profiles` (one per RSVP, keyed by email, `requested | accepted | declined`), `memos`, `memoComments`, `reactions`, `channels`, `messages`.
- `convex/lib/viewer.ts`: who can do what. Reads are public; every mutation calls `requireParticipant` (accepted, or in `ADMIN_EMAILS`).
- `components/memo/`: the memo page. The body is a Tiptap doc saved as JSON with a 700ms debounce (last write wins; no live cursors yet). Inline comments are a `comment` mark on the text with an id that `memoComments.anchorId` points at; resolving a thread hides its highlight.
- `app/chat/`: two-channel chat, publicly readable.
- `app/llms.txt`: event info plus every memo as plain text.

## Not built yet

From the spec: unconference calendar (propose/RSVP to sessions tied to memos), 1:1 suggestions, an MCP server, `@claude` in chat and comments (see just-write's `convex/chatTasks.ts`), real-time collaborative editing (Tiptap + Yjs), and the printed memo book.
