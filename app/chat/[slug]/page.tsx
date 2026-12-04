import { Chat } from "./chat";

export const metadata = { title: "Chat" };

export default async function Page({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <Chat slug={slug} />;
}
