import { MemoPage } from "@/components/memo/memo-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <MemoPage id={id} />;
}
