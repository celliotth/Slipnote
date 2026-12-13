import type { Metadata } from "next";
import { connection } from "next/server";
import { HubScreen } from "@/components/hub/HubScreen";

export const metadata: Metadata = { title: "SlipNote", robots: { index: false, follow: false } };
export const instant = false;

/** The TV hub as a paired screen sees it. The secret in the link is the screen's only sign-in. */
export default async function HubDisplayPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  return <HubScreen token={token} />;
}
