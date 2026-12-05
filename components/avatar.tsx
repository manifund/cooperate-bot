// Humans get circles. (Agents, when they arrive, get rounded squares with a halo:
// see AgentGlyph in ./logo.)
const COLORS = ["#FF5C8A", "#F2B705", "#1BA37A", "#E8743B", "#8F5BD7", "#2BA3C4"];

// A person's color: their avatar's, and their cursor's when they're on a page.
export const colorFor = (name: string) =>
  COLORS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];

export function Avatar({
  name,
  image,
  size = 26,
}: {
  name: string;
  image?: string | null;
  size?: number;
}) {
  if (image)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={image}
        alt=""
        width={size}
        height={size}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const color = colorFor(name);
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, background: color, fontSize: size * 0.38 }}
    >
      {size >= 30 ? initials : ""}
    </span>
  );
}
