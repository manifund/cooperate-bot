import { ConvexError, v, type Infer } from "convex/values";
import { attending } from "./schema";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { getViewer, inviteByEmail, profileByEmail, requireAdmin } from "./lib/viewer";

// The invite whitelist (schema `invites`). Signing in with an invited email accepts you
// (profiles.claim); invitees then answer yes / maybe / no on /rsvp (profiles.setAttending).

// For the "Invited? Enter your email" box on /rsvp. Organizers decided it's fine that this
// tells anyone whether an email is invited.
export const lookup = query({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const invite = await inviteByEmail(ctx, email);
    return invite ? { name: invite.name } : null;
  },
});

// Has this invite been answered? People who RSVP'd yes or maybe show under "Coming" instead;
// people who said no drop off the page.
function answered(i: Doc<"invites">, p: Doc<"profiles"> | null) {
  if (i.attending) return true;
  if (!p) return false;
  if (p.attending) return true;
  return !p.invited && p.status === "accepted"; // accepted before invites existed
}

// Public invitees who haven't answered yet, for /people.
export const publicList = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("invites").collect();
    const seen = new Set<string>();
    const out: { _id: Doc<"invites">["_id"]; name: string; relevance?: string }[] = [];
    for (const i of rows) {
      if (!i.public || seen.has(i.name)) continue;
      seen.add(i.name);
      if (answered(i, await profileByEmail(ctx, i.email))) continue;
      out.push({ _id: i._id, name: i.name, relevance: i.relevance });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  },
});

// Organizers: the whole whitelist, with whether each person has signed in and answered.
export const allForAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const rows = await ctx.db.query("invites").collect();
    return await Promise.all(
      rows.map(async (i) => {
        const p = await profileByEmail(ctx, i.email);
        return { ...i, attending: p?.attending ?? i.attending, signedUp: !!p };
      }),
    );
  },
});

const fields = {
  email: v.string(),
  name: v.string(),
  affiliation: v.optional(v.string()),
  relevance: v.optional(v.string()),
  location: v.optional(v.string()),
  notes: v.optional(v.string()),
  public: v.boolean(),
};
const fieldsObject = v.object(fields);
type Fields = Infer<typeof fieldsObject>;

function clean(f: Fields) {
  const email = f.email.trim().toLowerCase();
  if (!email.includes("@")) throw new ConvexError(`Not an email: ${f.email}`);
  const name = f.name.trim();
  if (!name) throw new ConvexError("Add a name.");
  const opt = (s?: string) => s?.trim() || undefined;
  return {
    email,
    name,
    affiliation: opt(f.affiliation),
    relevance: opt(f.relevance),
    location: opt(f.location),
    notes: opt(f.notes),
    public: f.public,
  };
}

// Adds or updates by email. Someone who already asked for an invite is accepted now.
async function upsert(ctx: MutationCtx, f: Fields) {
  const row = clean(f);
  const existing = await inviteByEmail(ctx, row.email);
  if (existing) await ctx.db.patch(existing._id, row);
  else await ctx.db.insert("invites", row);
  const p = await profileByEmail(ctx, row.email);
  if (p && p.status === "requested") await ctx.db.patch(p._id, { status: "accepted" });
}

export const add = mutation({
  args: fields,
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    await upsert(ctx, args);
  },
});

export const setPublic = mutation({
  args: { id: v.id("invites"), public: v.boolean() },
  handler: async (ctx, { id, public: isPublic }) => {
    await requireAdmin(ctx);
    await ctx.db.patch(id, { public: isPublic });
  },
});

// Takes someone off the whitelist. A profile they already have stays as it is.
export const remove = mutation({
  args: { id: v.id("invites") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    await ctx.db.delete(id);
  },
});

// Bulk import, e.g. from the invite sheet: `bunx convex run invites:importMany '{"rows":[…]}'`.
export const importMany = internalMutation({
  args: { rows: v.array(fieldsObject) },
  handler: async (ctx, { rows }) => {
    for (const r of rows) await upsert(ctx, r);
    return rows.length;
  },
});

// /admin People tab: every invite and every other non-bot profile, one row each, joined by email.
export const crm = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (!viewer?.isAdmin) return null;
    const invites = await ctx.db.query("invites").collect();
    const profiles = (await ctx.db.query("profiles").collect()).filter((p) => !p.bot);
    const byEmail = new Map(profiles.map((p) => [p.email, p]));
    const used = new Set<string>();
    const row = (i: Doc<"invites"> | null, p: Doc<"profiles"> | undefined) => ({
      key: i?._id ?? p!._id,
      inviteId: i?._id,
      profileId: p?._id,
      email: i?.email ?? p!.email,
      name: i?.name ?? p!.name,
      affiliation: i?.affiliation ?? p?.affiliation,
      relevance: i?.relevance,
      location: i?.location,
      notes: i?.notes,
      public: i?.public ?? false,
      invitedAt: i?.invitedAt,
      repingedAt: i?.repingedAt,
      toldUs: i?.attending,
      attending:
        p?.attending ??
        i?.attending ??
        (p && !p.invited && p.status === "accepted" ? ("yes" as const) : undefined),
      status: p?.status,
      rsvpNote: p?.note,
      memoIdea: p?.memoIdea,
      aiAlong: p?.aiAlong,
      bio: p?.bio,
      url: p?.url,
      addedAt: Math.min(i?._creationTime ?? Infinity, p?._creationTime ?? Infinity),
    });
    const out = invites.map((i) => {
      const p = byEmail.get(i.email);
      if (p) used.add(p.email);
      return row(i, p);
    });
    for (const p of profiles) if (!used.has(p.email)) out.push(row(null, p));
    return out;
  },
});

// Edits from the People tab of /admin. Dates are ms; null clears them.
export const updateCrm = mutation({
  args: {
    ids: v.array(v.id("invites")),
    patch: v.object({
      name: v.optional(v.string()),
      affiliation: v.optional(v.string()),
      relevance: v.optional(v.string()),
      location: v.optional(v.string()),
      notes: v.optional(v.string()),
      public: v.optional(v.boolean()),
      invitedAt: v.optional(v.union(v.number(), v.null())),
      repingedAt: v.optional(v.union(v.number(), v.null())),
      attending: v.optional(v.union(attending, v.null())),
    }),
  },
  handler: async (ctx, { ids, patch }) => {
    await requireAdmin(ctx);
    const out: Partial<Doc<"invites">> = {};
    for (const [k, val] of Object.entries(patch)) {
      if (val === undefined) continue;
      if (k === "name") {
        if (!(val as string).trim()) throw new ConvexError("Add a name.");
        out.name = (val as string).trim();
      } else if (k === "attending") {
        out.attending = (val as Doc<"invites">["attending"] | null) ?? undefined;
      } else if (typeof val === "string") {
        (out as Record<string, unknown>)[k] = val.trim() || undefined;
      } else {
        (out as Record<string, unknown>)[k] = val ?? undefined;
      }
    }
    for (const id of ids) await ctx.db.patch(id, out);
  },
});

// Record an email blast by address: `bunx convex run invites:markEmailed '{"emails":[…]}'`.
// The first send sets invitedAt; a later one counts as a re-ping. Addresses in `bounced` get a
// note instead. Returns emails not on the list.
export const markEmailed = internalMutation({
  args: {
    emails: v.array(v.string()),
    at: v.optional(v.number()),
    bounced: v.optional(v.array(v.string())),
  },
  handler: async (ctx, { emails, at, bounced = [] }) => {
    const when = at ?? Date.now();
    const day = new Date(when).toISOString().slice(0, 10);
    const missing: string[] = [];
    for (const e of emails) {
      const i = await inviteByEmail(ctx, e);
      if (!i) missing.push(e);
      else if (bounced.includes(e)) {
        const note = `Invite email bounced ${day}; find another address.`;
        await ctx.db.patch(i._id, { notes: i.notes ? `${i.notes}\n${note}` : note });
      } else if (!i.invitedAt) await ctx.db.patch(i._id, { invitedAt: when });
      else if (when - i.invitedAt > 60 * 60 * 1000) await ctx.db.patch(i._id, { repingedAt: when });
    }
    return missing;
  },
});

// Record answers people gave by email or DM:
// `bunx convex run invites:setAnswer '{"emails":[…],"attending":"no"}'`. Returns emails not on the list.
export const setAnswer = internalMutation({
  args: { emails: v.array(v.string()), attending: v.union(attending, v.null()) },
  handler: async (ctx, { emails, attending: answer }) => {
    const missing: string[] = [];
    for (const e of emails) {
      const i = await inviteByEmail(ctx, e);
      if (!i) missing.push(e);
      else await ctx.db.patch(i._id, { attending: answer ?? undefined });
    }
    return missing;
  },
});
