-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'MEMBER');

-- AlterTable
ALTER TABLE "User" ADD COLUMN "role" "UserRole" NOT NULL DEFAULT 'MEMBER';

-- The first person in each household becomes its admin.
UPDATE "User" SET "role" = 'ADMIN'
WHERE "id" IN (
  SELECT DISTINCT ON ("householdId") "id" FROM "User" ORDER BY "householdId", "createdAt" ASC
);

-- AlterTable
ALTER TABLE "Household" ADD COLUMN "weatherPlace" TEXT;
