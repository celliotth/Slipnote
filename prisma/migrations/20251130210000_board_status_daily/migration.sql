-- CreateEnum
CREATE TYPE "TodoStatus" AS ENUM ('TODO', 'IN_PROGRESS', 'ON_HOLD', 'DONE');

-- AlterTable
ALTER TABLE "Household" ADD COLUMN     "timeZone" TEXT NOT NULL DEFAULT 'America/Chicago',
ADD COLUMN     "dailyPrintEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "dailyPrintTime" TEXT NOT NULL DEFAULT '07:00';

-- AlterTable
ALTER TABLE "TodoItem" ADD COLUMN     "status" "TodoStatus" NOT NULL DEFAULT 'TODO',
ADD COLUMN     "assigneeId" TEXT;

UPDATE "TodoItem" SET "status" = 'DONE' WHERE "done" = true;
UPDATE "TodoItem" SET "status" = 'TODO' WHERE "done" = false;

ALTER TABLE "TodoItem" DROP COLUMN "done";

-- CreateTable
CREATE TABLE "DailyPrintLog" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "localDate" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DailyPrintLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DailyPrintLog_householdId_localDate_key" ON "DailyPrintLog"("householdId", "localDate");

-- AddForeignKey
ALTER TABLE "TodoItem" ADD CONSTRAINT "TodoItem_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyPrintLog" ADD CONSTRAINT "DailyPrintLog_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;