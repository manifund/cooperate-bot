import type { Crowd } from "@/lib/presence";
import { Avatar } from "./avatar";

// Who else is on this page: overlapping avatars, then a count of signed-out readers.
// Renders nothing when you're alone.
export function HereNow({
  crowd,
  max = 4,
  size = 26,
}: {
  crowd: Crowd;
  max?: number;
  size?: number;
}) {
  const { named, anonymous } = crowd;
  if (!named.length && !anonymous) return null;
  const shown = named.slice(0, max);
  const extra = named.length - shown.length + anonymous;
  const names = named.map((p) => p.name);
  const label =
    [
      names.join(", "),
      anonymous ? `${anonymous} signed-out ${anonymous === 1 ? "reader" : "readers"}` : "",
    ]
      .filter(Boolean)
      .join(" and ") + " here now";
  return (
    <div className="flex items-center gap-2" title={label} aria-label={label} role="status">
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden>
        <span className="bg-accept absolute inline-flex h-full w-full animate-ping rounded-full opacity-40 motion-reduce:hidden" />
        <span className="bg-accept relative inline-flex h-2 w-2 rounded-full" />
      </span>
      {shown.length > 0 && (
        <span className="flex -space-x-1.5" aria-hidden>
          {shown.map((p) => (
            <span key={p.who} className="rounded-full ring-2 ring-white">
              <Avatar name={p.name} image={p.image} size={size} />
            </span>
          ))}
        </span>
      )}
      <span className="text-muted text-sm whitespace-nowrap" aria-hidden>
        {shown.length === 0
          ? `${anonymous} reading`
          : extra > 0
            ? `+${extra}`
            : shown.length === 1
              ? shown[0].name.split(" ")[0]
              : "here"}
      </span>
    </div>
  );
}
