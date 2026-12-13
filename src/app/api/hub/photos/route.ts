import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { saveUploadedHubPhoto } from "@/lib/hub/photos";

const MAX_BYTES = 25 * 1024 * 1024;
const MAX_FILES = 30;

/** Photos uploaded for the TV slideshow (newest first). */
export async function GET() {
  const auth = await requireApiAuth();
  if ("error" in auth && auth.error) return auth.error;
  const photos = await prisma.hubPhoto.findMany({
    where: { householdId: auth.session!.householdId },
    orderBy: { createdAt: "desc" },
    select: { id: true, width: true, height: true, createdAt: true },
    take: 500,
  });
  return jsonOk({ photos: photos.map((p) => ({ ...p, ref: `u_${p.id}` })) });
}

/** Upload one or more photos (form field "photo"). They are resized for the TV and kept. */
export async function POST(req: Request) {
  const auth = await requireApiAuth(true);
  if ("error" in auth && auth.error) return auth.error;
  const form = await req.formData().catch(() => null);
  const files = (form?.getAll("photo") ?? []).filter((f): f is File => f instanceof File);
  if (!files.length) return jsonError("Choose a photo", 400);
  if (files.length > MAX_FILES) return jsonError(`Up to ${MAX_FILES} photos at a time`, 400);
  let added = 0;
  const failed: string[] = [];
  for (const f of files) {
    if (f.size > MAX_BYTES) {
      failed.push(`${f.name} is too big`);
      continue;
    }
    try {
      await saveUploadedHubPhoto(auth.session!.householdId, Buffer.from(await f.arrayBuffer()), auth.session!.userId);
      added++;
    } catch {
      failed.push(`${f.name} isn't a photo SlipNote can read`);
    }
  }
  return jsonOk({ added, failed });
}
