-- AlterTable
ALTER TABLE "PrintJob" ADD COLUMN     "ephemeral" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "purgedAt" TIMESTAMP(3);