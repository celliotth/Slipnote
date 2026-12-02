import { prisma } from "@/lib/db";
import { appConfig } from "@/config/app";

export async function isLoginRateLimited(email: string, ip: string): Promise<boolean> {
  const since = new Date(Date.now() - appConfig.loginRateLimitWindowMs);
  const failures = await prisma.loginAttempt.count({
    where: {
      success: false,
      createdAt: { gte: since },
      OR: [{ email: email.toLowerCase() }, { ip }],
    },
  });
  return failures >= appConfig.loginRateLimitMax;
}

export async function recordLoginAttempt(
  email: string,
  ip: string,
  success: boolean,
): Promise<void> {
  await prisma.loginAttempt.create({
    data: { email: email.toLowerCase(), ip, success },
  });
}

/**
 * PINs have few combinations, so PIN accounts get a stricter lock than passwords:
 * 5 wrong tries in 15 minutes, or 20 in a day, from anywhere.
 */
export async function isPinAccountLocked(email: string): Promise<boolean> {
  const login = email.toLowerCase();
  const now = Date.now();
  const [short, day] = await Promise.all([
    prisma.loginAttempt.count({ where: { email: login, success: false, createdAt: { gte: new Date(now - 15 * 60_000) } } }),
    prisma.loginAttempt.count({ where: { email: login, success: false, createdAt: { gte: new Date(now - 24 * 3_600_000) } } }),
  ]);
  return short >= 5 || day >= 20;
}
