import { Run } from "./run";

export const metadata = { title: "@bot run" };

export default async function Page({ params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  return <Run number={Number(number)} />;
}
