import { verifyPassword } from "@/lib/auth/password";

export async function verifyChildPin(pinHash: string | null, pin: string | undefined): Promise<boolean> {
  if (!pinHash) return true;
  if (!pin || pin.length < 4 || pin.length > 12) return false;
  return verifyPassword(pin, pinHash);
}