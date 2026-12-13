import { jsonError, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth/admin";
import { NestError, getNest, nestAuthUrl } from "@/lib/hub/nest";

/** The Google page where the family picks the doorbell to share with SlipNote. */
export async function POST() {
  const auth = await requireAdminApi(true);
  if (auth.error) return auth.error;
  try {
    return jsonOk({ url: nestAuthUrl(await getNest(auth.session.householdId)) });
  } catch (e) {
    return jsonError(e instanceof NestError ? e.message : "Couldn't start the Google sign-in", 400);
  }
}
