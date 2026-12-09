// People type their site as "jordinne.ink" as often as "https://jordinne.ink".
// Without a scheme the browser treats it as a path on cooperate.bot, so add one.
export function externalUrl(url: string): string {
  const u = url.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return u;
  return `https://${u.replace(/^\/+/, "")}`;
}
