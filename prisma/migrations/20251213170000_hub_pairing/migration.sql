-- CreateTable
CREATE TABLE "HubPairing" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "secretHash" TEXT NOT NULL,
    "displayToken" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HubPairing_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HubPairing_code_key" ON "HubPairing"("code");

-- CreateIndex
CREATE UNIQUE INDEX "HubPairing_secretHash_key" ON "HubPairing"("secretHash");

-- CreateIndex
CREATE INDEX "HubPairing_expiresAt_idx" ON "HubPairing"("expiresAt");

