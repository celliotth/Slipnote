import type { Metadata } from "next";
import { HubScreen } from "@/components/hub/HubScreen";

export const metadata: Metadata = { title: "TV hub preview" };

/** Preview of the TV hub for someone signed in (a paired TV uses /hub/<its secret>). */
export default function HubPreviewPage() {
  return <HubScreen token={null} />;
}
