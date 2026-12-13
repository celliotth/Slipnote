-- AlterTable
ALTER TABLE "HubSettings" ADD COLUMN     "presenceEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "presenceIdleMinutes" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "screensaverEffect" TEXT NOT NULL DEFAULT 'pan',
ADD COLUMN     "screensaverStyle" TEXT NOT NULL DEFAULT 'pile';

-- AlterTable
ALTER TABLE "HubDisplay" ADD COLUMN     "overrides" TEXT NOT NULL DEFAULT '{}';

