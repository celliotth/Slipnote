import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

function resolveSeedPassword(): string {
  const fromEnv = process.env.SLIPNOTE_SEED_PASSWORD?.trim();
  if (fromEnv) return fromEnv;
  const generated = crypto.randomBytes(18).toString("base64url");
  console.log("");
  console.log("═".repeat(60));
  console.log("SLIPNOTE FIRST-RUN LOGIN PASSWORD (shown once — save it now)");
  console.log(`  owner@home.local  /  partner@home.local`);
  console.log(`  Password: ${generated}`);
  console.log("Each user must change this password on first login.");
  console.log("═".repeat(60));
  console.log("");
  return generated;
}

async function main() {
  const household = await prisma.household.upsert({
    where: { id: "seed-household" },
    update: {},
    create: { id: "seed-household", name: "Home" },
  });

  const plainPassword = resolveSeedPassword();
  if (plainPassword === "changeme") {
    throw new Error("Refusing to seed with password 'changeme'. Set SLIPNOTE_SEED_PASSWORD.");
  }
  const passwordHash = await bcrypt.hash(plainPassword, 12);

  for (const u of [
    { email: "owner@home.local", name: "Owner" },
    { email: "partner@home.local", name: "Partner" },
  ]) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: {
        email: u.email,
        name: u.name,
        passwordHash,
        mustChangePassword: true,
        householdId: household.id,
      },
    });
  }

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