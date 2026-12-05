import { notFound } from "next/navigation";
import { DevLogin } from "./dev-login";

export const metadata = { title: "Dev login", robots: { index: false } };

// Test-only sign-in: /dev/login?as=alice[&status=accepted|requested|declined|none][&next=/chat]
// Never on production or the shared backend; the Convex side refuses there too (convex/lib/dev.ts).
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL ?? "";
  if (process.env.VERCEL_ENV === "production" || convexUrl.includes("incredible-skunk-751"))
    notFound();
  const params = await searchParams;
  const one = (k: string) => (typeof params[k] === "string" ? params[k] : undefined);
  return <DevLogin as={one("as")} status={one("status")} next={one("next")} />;
}
