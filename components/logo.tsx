// The cooperate bot: a robot head with a halo. In the prisoner's dilemma, "CooperateBot"
// is the strategy that always cooperates.
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" className="shrink-0">
      <ellipse cx="14" cy="4.5" rx="8" ry="2.4" fill="none" stroke="#2F4BFF" strokeWidth="2" />
      <rect x="4" y="9" width="20" height="17" rx="5" fill="#111111" />
      <circle cx="10" cy="17" r="2" fill="#FFFFFF" />
      <circle cx="18" cy="17" r="2" fill="#FFFFFF" />
    </svg>
  );
}

// The glyph for anything an AI did: a blue robot head with a halo.
export function AgentGlyph({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true" className="shrink-0">
      <ellipse cx="13" cy="4" rx="7" ry="2.2" fill="none" stroke="#2F4BFF" strokeWidth="1.8" />
      <rect x="4" y="8" width="18" height="16" rx="5" fill="#2F4BFF" />
      <circle cx="9.5" cy="15.5" r="1.8" fill="#FFFFFF" />
      <circle cx="16.5" cy="15.5" r="1.8" fill="#FFFFFF" />
    </svg>
  );
}
