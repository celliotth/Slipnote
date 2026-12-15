import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { readSchoolCalendar } from "@/lib/calendar/school-pdf";
import { pdfToPages } from "@/lib/calendar/school-pdf-extract";
import { logEvent } from "@/lib/log";
import { fetchPublicPdf } from "@/lib/calendar/ics-fetch";

const MAX_BYTES = 15 * 1024 * 1024;

/**
 * Read a school calendar PDF (form field "file", or a link in form field "url") and return what it
 * found. Nothing is saved yet.
 */
export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const link = form?.get("url");
  let data: Uint8Array;
  if (file instanceof File) {
    if (file.size > MAX_BYTES) return jsonError("That file is too big (15 MB at most).", 400);
    data = new Uint8Array(await file.arrayBuffer());
  } else if (typeof link === "string" && link.trim()) {
    try {
      data = await fetchPublicPdf(link.trim(), MAX_BYTES);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Couldn't download that link.";
      return jsonError(/abort|timeout/i.test(message) ? "The link took too long to answer. Try again." : message.replace(/^ICS URL/, "The link"), 400);
    }
  } else return jsonError("Choose a PDF file or paste a link to one.", 400);
  if (String.fromCharCode(...data.slice(0, 5)) !== "%PDF-") return jsonError("That isn't a PDF. Save or print the calendar as a PDF and try again.", 400);
  try {
    const pages = await pdfToPages(data);
    return jsonOk(readSchoolCalendar(pages));
  } catch (e) {
    logEvent("warn", "calendar", "Could not read a school calendar PDF", e instanceof Error ? e.message : String(e));
    return jsonError("Couldn't read that PDF. If it's password-protected or damaged, try saving it again as a new PDF.", 400);
  }
}
