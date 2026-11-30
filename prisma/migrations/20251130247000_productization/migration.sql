CREATE TYPE "PrinterRole" AS ENUM ('DEFAULT', 'KITCHEN', 'OFFICE');

ALTER TABLE "Household" ADD COLUMN "theme" TEXT NOT NULL DEFAULT 'warm';
ALTER TABLE "Household" ADD COLUMN "setupCompleted" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Printer" ADD COLUMN "role" "PrinterRole" NOT NULL DEFAULT 'DEFAULT';

CREATE TABLE "GuestLink" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT 'Guest',
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GuestLink_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GuestLink_tokenHash_key" ON "GuestLink"("tokenHash");
CREATE INDEX "GuestLink_householdId_idx" ON "GuestLink"("householdId");

ALTER TABLE "GuestLink" ADD CONSTRAINT "GuestLink_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;