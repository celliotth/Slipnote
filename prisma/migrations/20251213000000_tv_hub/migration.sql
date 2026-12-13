-- AlterTable
ALTER TABLE "CalendarSource" ADD COLUMN     "color" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "hubKind" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "showOnHub" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "HubSettings" (
    "householdId" TEXT NOT NULL,
    "showPhotos" BOOLEAN NOT NULL DEFAULT true,
    "showWeather" BOOLEAN NOT NULL DEFAULT true,
    "showCalendar" BOOLEAN NOT NULL DEFAULT true,
    "showTodos" BOOLEAN NOT NULL DEFAULT true,
    "showChores" BOOLEAN NOT NULL DEFAULT true,
    "showShopping" BOOLEAN NOT NULL DEFAULT true,
    "showDinner" BOOLEAN NOT NULL DEFAULT true,
    "schoolMenuUrl" TEXT NOT NULL DEFAULT '',
    "schoolMeals" TEXT NOT NULL DEFAULT 'lunch',
    "showWifi" BOOLEAN NOT NULL DEFAULT false,
    "wifiSsid" TEXT NOT NULL DEFAULT '',
    "wifiSecretCiphertext" TEXT NOT NULL DEFAULT '',
    "wifiSecurity" TEXT NOT NULL DEFAULT 'WPA',
    "wifiHidden" BOOLEAN NOT NULL DEFAULT false,
    "calendarDays" INTEGER NOT NULL DEFAULT 7,
    "calendarWeeks" INTEGER NOT NULL DEFAULT 4,
    "layout" TEXT NOT NULL DEFAULT 'auto',
    "style" TEXT NOT NULL DEFAULT 'classic',
    "photoSeconds" INTEGER NOT NULL DEFAULT 20,
    "driveFolderUrl" TEXT NOT NULL DEFAULT '',
    "photoFit" TEXT NOT NULL DEFAULT 'cover',
    "pixelShift" BOOLEAN NOT NULL DEFAULT true,
    "swapHours" INTEGER NOT NULL DEFAULT 3,
    "photoBreakMinutes" INTEGER NOT NULL DEFAULT 3,
    "quietStart" TEXT NOT NULL DEFAULT '00:00',
    "quietEnd" TEXT NOT NULL DEFAULT '05:30',
    "quietMode" TEXT NOT NULL DEFAULT 'clock',
    "reloadVersion" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HubSettings_pkey" PRIMARY KEY ("householdId")
);

-- CreateTable
CREATE TABLE "HubDisplay" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "lastSeenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HubDisplay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HubPhoto" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "uploadedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HubPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HubDisplay_tokenHash_key" ON "HubDisplay"("tokenHash");

-- CreateIndex
CREATE INDEX "HubDisplay_householdId_idx" ON "HubDisplay"("householdId");

-- CreateIndex
CREATE INDEX "HubPhoto_householdId_idx" ON "HubPhoto"("householdId");

-- AddForeignKey
ALTER TABLE "HubSettings" ADD CONSTRAINT "HubSettings_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubDisplay" ADD CONSTRAINT "HubDisplay_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubPhoto" ADD CONSTRAINT "HubPhoto_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;
