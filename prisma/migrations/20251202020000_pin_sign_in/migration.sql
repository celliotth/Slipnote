-- CreateEnum
CREATE TYPE "CredentialType" AS ENUM ('PASSWORD', 'PIN');

-- AlterTable
ALTER TABLE "User" ADD COLUMN "credentialType" "CredentialType" NOT NULL DEFAULT 'PASSWORD';
