import { Chat } from "../chat";

export const metadata = { title: "Chat" };

export default async function Page({
  params,
}: {
  params: Promise<{ slug: string; thread: string }>;
}) {
  const { slug, thread } = await params;
  return <Chat slug={slug} threadId={thread} />;
}
