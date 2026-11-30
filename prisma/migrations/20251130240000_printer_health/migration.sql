-- Printer health + paper usage tracking
ALTER TABLE "Printer" ADD COLUMN "statusOffline" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Printer" ADD COLUMN "statusPaperOut" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Printer" ADD COLUMN "statusPaperLow" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Printer" ADD COLUMN "paperUsageCounter" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Printer" ADD COLUMN "lowPaperThreshold" INTEGER;
ALTER TABLE "Printer" ADD COLUMN "lastHealthCheckAt" TIMESTAMP(3);