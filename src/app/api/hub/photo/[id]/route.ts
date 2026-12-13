import { jsonError } from "@/lib/api";
import { hubViewer } from "@/lib/hub/auth";
import { hubPhotoJpeg } from "@/lib/hub/photos";

type Params = { params: Promise<{ id: string }> };

/** One slideshow photo as a JPEG sized for the TV. */
export async function GET(req: Request, { params }: Params) {
  const viewer = await hubViewer(req);
  if (!viewer) return jsonError("Unauthorized", 401);
  const { id } = await params;
  if (!/^[ud]_[A-Za-z0-9_-]{5,200}$/.test(id)) return jsonError("Not found", 404);
  try {
    const jpeg = await hubPhotoJpeg(viewer.householdId, id);
    if (!jpeg) return jsonError("Not found", 404);
    return new Response(new Uint8Array(jpeg), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, max-age=604800, immutable",
      },
    });
  } catch {
    return jsonError("Could not load that photo", 502);
  }
}
