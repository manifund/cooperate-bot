import { ConvexError, v, type Infer } from "convex/values";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { inviteByEmail, profileByEmail, requireAdmin } from "./lib/viewer";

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
function answered(p: Doc<"profiles"> | null) {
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
      if (answered(await profileByEmail(ctx, i.email))) continue;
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
        return { ...i, attending: p?.attending, signedUp: !!p };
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
