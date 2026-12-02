-- AlterEnum
ALTER TYPE "PrintJobStatus" ADD VALUE 'HELD';

-- AlterTable
ALTER TABLE "PrintJob" ADD COLUMN "nextAttemptAt" TIMESTAMP(3);
