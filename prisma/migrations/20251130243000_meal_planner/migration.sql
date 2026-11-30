CREATE TABLE "MealPlanWeek" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "weekStart" TEXT NOT NULL,
    "dinnerMon" TEXT NOT NULL DEFAULT '',
    "dinnerTue" TEXT NOT NULL DEFAULT '',
    "dinnerWed" TEXT NOT NULL DEFAULT '',
    "dinnerThu" TEXT NOT NULL DEFAULT '',
    "dinnerFri" TEXT NOT NULL DEFAULT '',
    "dinnerSat" TEXT NOT NULL DEFAULT '',
    "dinnerSun" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MealPlanWeek_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MealPlanWeek_householdId_weekStart_key" ON "MealPlanWeek"("householdId", "weekStart");

ALTER TABLE "MealPlanWeek" ADD CONSTRAINT "MealPlanWeek_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;