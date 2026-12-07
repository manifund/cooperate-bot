import { ConvexError } from "convex/values";
import { REACT_KINDS } from "../schema";

// One emoji (with any skin tone, ZWJ joins or flag pairs), not arbitrary text.
const EMOJI =
  /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|[‍️⃣#*0-9])+$/u;
const PICTO = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;

export function isEmoji(s: string) {
  return s.length > 0 && s.length <= 32 && EMOJI.test(s) && PICTO.test(s);
}

// A memo or comment react: a named one (agree, crux…) or any emoji.
export function checkMemoReact(kind: string) {
  if ((REACT_KINDS as readonly string[]).includes(kind) || isEmoji(kind)) return kind;
  throw new ConvexError(`Use an emoji or one of: ${REACT_KINDS.join(", ")}.`);
}

export function checkEmoji(emoji: string) {
  const e = emoji.trim();
  if (!isEmoji(e)) throw new ConvexError("Reactions are a single emoji.");
  return e;
}
