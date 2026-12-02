-- CreateTable
CREATE TABLE "VoiceSettings" (
    "householdId" TEXT NOT NULL,
    "transcribeUrl" TEXT NOT NULL DEFAULT '',
    "transcribeKey" TEXT NOT NULL DEFAULT '',
    "transcribeModel" TEXT NOT NULL DEFAULT '',
    "llmUrl" TEXT NOT NULL DEFAULT '',
    "llmKey" TEXT NOT NULL DEFAULT '',
    "llmModel" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VoiceSettings_pkey" PRIMARY KEY ("householdId")
);

-- AddForeignKey
ALTER TABLE "VoiceSettings" ADD CONSTRAINT "VoiceSettings_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;
