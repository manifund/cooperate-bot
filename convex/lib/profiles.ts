import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

// What anyone can see about a person: no email, no RSVP note.
export function publicProfile(p: Doc<"profiles">) {
  return {
    _id: p._id,
    name: p.name,
    affiliation: p.affiliation,
    bio: p.bio,
    url: p.url,
    image: p.image,
    bot: p.bot,
  };
}
export type PublicProfile = ReturnType<typeof publicProfile>;

// Loads each distinct profile once.
export async function loadProfiles(ctx: QueryCtx, ids: Id<"profiles">[]) {
  const unique = [...new Set(ids)];
  const rows = await Promise.all(unique.map((id) => ctx.db.get(id)));
  const map = new Map<Id<"profiles">, PublicProfile>();
  rows.forEach((p) => p && map.set(p._id, publicProfile(p)));
  return map;
}
