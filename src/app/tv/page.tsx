import { redirect } from "next/navigation";

/** Short address to type on a TV's browser: /tv. */
export default function TvShortcut() {
  redirect("/hub/new");
}
