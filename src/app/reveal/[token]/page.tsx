import { connection } from "next/server";
import { RevealClient } from "./RevealClient";

export const instant = false;

export default async function RevealPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await connection();
  const { token } = await params;
  return <RevealClient token={token} />;
}