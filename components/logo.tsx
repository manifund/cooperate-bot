// The cooperate bot: a robot head with a halo. In the prisoner's dilemma, "CooperateBot"
// is the strategy that always cooperates.
export function Logo({
  size = 32,
  animate = false,
}: {
  size?: number;
  animate?: boolean;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      className="shrink-0"
    >
      <ellipse
        cx="32"
        cy="10"
        rx="15"
        ry="4.5"
        fill="none"
        stroke="#f2c14e"
        strokeWidth="4"
        className={animate ? "halo-rise" : undefined}
      />
      <rect x="10" y="20" width="44" height="36" rx="12" fill="#0f3d2e" />
      <rect x="5" y="32" width="5" height="12" rx="2.5" fill="#0f3d2e" />
      <rect x="54" y="32" width="5" height="12" rx="2.5" fill="#0f3d2e" />
      <circle cx="24" cy="36" r="5" fill="#e8f1ec" />
      <circle cx="40" cy="36" r="5" fill="#e8f1ec" />
      <path
        d="M24 46 Q32 51 40 46"
        fill="none"
        stroke="#f2c14e"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
