import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const ACCOUNTS = [
  { email: "owner@home.local", name: "Owner", role: "Owner", userRole: "ADMIN" },
  { email: "partner@home.local", name: "Partner", role: "Partner (wife)", userRole: "MEMBER" },
] as const;

function resolveSeedPassword(): string {
  const fromEnv = process.env.SLIPNOTE_SEED_PASSWORD?.trim();
  if (fromEnv) return fromEnv;
  return crypto.randomBytes(18).toString("base64url");
}

function printSignInBanner(password: string) {
  const publicUrl = process.env.SLIPNOTE_PUBLIC_URL?.trim();
  console.log("");
  console.log("═".repeat(62));
  console.log("  SLIPNOTE — household sign-in (save this; shown once)");
  console.log("═".repeat(62));
  for (const u of ACCOUNTS) {
    console.log(`  ${u.role}`);
    console.log(`    Email:    ${u.email}`);
    console.log(`    Password: ${password}`);
    console.log("");
  }
  console.log("  First login requires a new password (each person).");
  if (publicUrl) {
    console.log(`  App URL (share with partner): ${publicUrl}`);
  } else {
    console.log("  Tip: set SLIPNOTE_PUBLIC_URL in .env for tunnel/PWA links.");
  }
  console.log("═".repeat(62));
  console.log("");
}

async function main() {
  const household = await prisma.household.upsert({
    where: { id: "seed-household" },
    update: {},
    create: { id: "seed-household", name: "Home", setupCompleted: false },
  });

  const plainPassword = resolveSeedPassword();
  if (plainPassword === "changeme") {
    throw new Error("Refusing to seed with password 'changeme'. Set SLIPNOTE_SEED_PASSWORD.");
  }

  const passwordHash = await bcrypt.hash(plainPassword, 12);

  for (const u of ACCOUNTS) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: {
        email: u.email,
        name: u.name,
        passwordHash,
        mustChangePassword: true,
        role: u.userRole,
        householdId: household.id,
      },
    });
  }

  printSignInBanner(plainPassword);

  const list = await prisma.todoList.upsert({
    where: { id: "seed-list" },
    update: {},
    create: {
      id: "seed-list",
      householdId: household.id,
      title: "This week",
    },
  });

  await prisma.todoItem.upsert({
    where: { id: "seed-item-1" },
    update: {},
    create: {
      id: "seed-item-1",
      listId: list.id,
      title: "Try a test print",
      dueAt: new Date(),
      recurring: "daily",
    },
  });

  await prisma.todoList.upsert({
    where: { id: "seed-shopping-list" },
    update: { kind: "SHOPPING" },
    create: {
      id: "seed-shopping-list",
      householdId: household.id,
      title: "Shopping",
      kind: "SHOPPING",
      visibility: "SHARED",
    },
  });

  await prisma.printer.upsert({
    where: { id: "seed-printer" },
    update: {},
    create: {
      id: "seed-printer",
      householdId: household.id,
      name: "Kitchen receipt printer",
      host: process.env.SLIPNOTE_SEED_PRINTER_HOST ?? "192.168.1.50",
      port: 9100,
      paperWidthMm: 80,
      columns: 48,
    },
  });

  console.log("Seed complete.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());