CREATE TABLE "VoiceRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VoiceRequest_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "VoiceRequest_userId_kind_createdAt_idx" ON "VoiceRequest"("userId", "kind", "createdAt");