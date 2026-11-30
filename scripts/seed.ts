import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const household = await prisma.household.upsert({
    where: { id: "seed-household" },
    update: {},
    create: { id: "seed-household", name: "Home" },
  });

  const passwordHash = await bcrypt.hash(process.env.SLIPNOTE_SEED_PASSWORD ?? "changeme", 12);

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

  console.log("Seed complete. Logins: owner@home.local / partner@home.local");
  console.log("Default password:", process.env.SLIPNOTE_SEED_PASSWORD ?? "changeme");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());