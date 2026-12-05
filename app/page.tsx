import { ConvexHttpClient } from "convex/browser";
import { Home } from "@/components/home/home";
import { api } from "@/convex/_generated/api";
import { seedKey } from "@/lib/seed-key";
import { QuerySeed } from "@/lib/seeded-query";

// The homepage is cached as static HTML, rendered as a signed-out reader sees it, and
// refreshed in the background at most this often. Live Convex queries take over on load.
export const revalidate = 30;

export default async function Page() {
  const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
  const [home, list] = await Promise.all([
    convex.query(api.memos.home, {}),
    convex.query(api.memos.list, {}),
  ]);
  const discussion = home ? await convex.query(api.memos.discussion, { memoId: home._id }) : null;
  const values: Record<string, unknown> = {
    [seedKey(api.profiles.me)]: null,
    [seedKey(api.memos.home)]: home,
    [seedKey(api.memos.list)]: list,
  };
  if (home && discussion) values[seedKey(api.memos.discussion, { memoId: home._id })] = discussion;
  return (
    <QuerySeed values={values}>
      <Home />
    </QuerySeed>
  );
}
