import type { Metadata } from "next";
import { NewScreen } from "./NewScreen";

export const metadata: Metadata = { title: "SlipNote screen" };

/** Open this (or /tv) on a TV, Fire TV or tablet to set it up as a SlipNote screen. */
export default function NewScreenPage() {
  return <NewScreen />;
}
