import { jsonOk } from "@/lib/api";
import { pushConfig } from "@/config/push";

export async function GET() {
  return jsonOk({
    publicKey: pushConfig.vapidPublicKey,
    enabled: pushConfig.enabled,
  });
}