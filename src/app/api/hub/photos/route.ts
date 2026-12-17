import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { saveUploadedHubPhoto, UnreadablePhotoError } from "@/lib/hub/photos";

// Requests pass through the middleware, which buffers at most 10 MB of body. The settings page
// shrinks bigger photos before sending them, one per request.
const MAX_BYTES = 9 * 1024 * 1024;
const MAX_FILES = 30;

/** Photos uploaded for the TV slideshow (newest first). */
export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const photos = await prisma.hubPhoto.findMany({
    where: { householdId: auth.session!.householdId, NOT: { fileName: "pending" } },
    orderBy: { createdAt: "desc" },
    // Every upload the slideshow can show, so each one can be removed here.
    select: { id: true, width: true, height: true, createdAt: true },
  });
  return jsonOk({ photos: photos.map((p) => ({ ...p, ref: `u_${p.id}` })) });
}

/** Upload one or more photos (form field "photo"). They are resized for the TV and kept. */
export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  // Grown-ups add photos to the family TV; kids' accounts don't.
  const me = await prisma.user.findUnique({ where: { id: auth.session!.userId }, select: { role: true } });
  if (!me || me.role === "CHILD") return jsonError("Ask a grown-up to add photos", 403);
  const form = await req.formData().catch(() => null);
  if (!form) return jsonError("Couldn't read the upload. Try one smaller photo at a time.", 400);
  const files = form.getAll("photo").filter((f): f is File => f instanceof File);
  if (!files.length) return jsonError("Choose a photo", 400);
  if (files.length > MAX_FILES) return jsonError(`Up to ${MAX_FILES} photos at a time`, 400);
  let added = 0;
  const failed: string[] = [];
  for (const f of files) {
    if (f.size > MAX_BYTES) {
      failed.push(`${f.name} is over 9 MB`);
      continue;
    }
    try {
      await saveUploadedHubPhoto(auth.session!.householdId, Buffer.from(await f.arrayBuffer()), auth.session!.userId);
      added++;
    } catch (e) {
      failed.push(
        e instanceof UnreadablePhotoError
          ? `${f.name} isn't a photo SlipNote can read`
          : `${f.name} couldn't be saved (the server's photo folder may be full or read-only)`,
      );
    }
  }
  return jsonOk({ added, failed });
}
